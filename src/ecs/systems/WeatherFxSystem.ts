import Phaser from 'phaser';
import { WEATHER, WEATHER_FX } from '../../config/visual';
import type { SeasonState } from '../../game/seasons';
import type { WeatherState } from '../../game/weather';
import { emission, flashAlpha, strikeIn, strikeSlot, weatherFxParams, weatherWeight, type Strike, type WeatherFxParams } from '../../game/weatherFx';
import { WEATHER_KEYS, generateWeatherArt } from '../../iso/art/weatherArt';
import { tileToScreen } from '../../iso/coordinates';
import { liveView, type ViewRect } from '../../iso/liveView';
import { settingsStore } from '../../ui/settings';
import type { WeatherAudio } from '../../audio/WeatherAudio';

/** Above the ambient motes (8 500) and the cloud shadows (9 000), under the fog of war (10 000). */
const PARTICLE_DEPTH = 9_000.5;
const VEIL_DEPTH = 9_500;
const FLASH_DEPTH = 9_550;
/** The veil layers are drawn at this fraction of the screen and scaled up (soft fog needs no detail). */
const VEIL_RES = 1 / 4;
/** Screen px of veil beyond each view edge. */
const VEIL_PAD = 48;
const FLASH_COLOR = 0xdfe8ff;
/** Tiles of weather beyond the map edge (none: past it the fog of war's margin fades into the void). */
const EDGE_TILES = 0;
const DEG = Math.PI / 180;

/** What the weather dims (the match's LightManager). */
export interface AmbientLight {
  setAmbientScale(k: number): void;
}

const lerp = (a: readonly [number, number], t: number): number => a[0] + (a[1] - a[0]) * t;

/**
 * The weather's look (M37): rain streaks slanted by the wind with ground
 * splashes, soft swaying snowflakes, a drifting fog veil, lightning
 * flashes with seeded thunder, the scene's light dimmed by the clouds,
 * and the rain and wind sound. Purely visual: it reads the weather the
 * SeasonDirector forwards and the game clock; it never touches the ECS.
 * The particles keep a constant density and size on screen at any zoom.
 * The display toggle (settings `weatherFx`) clears all of it; the season
 * colours and the roof snow are not part of it.
 */
export class WeatherFxSystem {
  private readonly rain: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly splash: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly snow: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly rainZone = new Phaser.Geom.Rectangle(0, 0, 1, 1);
  private readonly splashZone = new Phaser.Geom.Rectangle(0, 0, 1, 1);
  private readonly snowZone = new Phaser.Geom.Rectangle(0, 0, 1, 1);
  private readonly veils: Phaser.GameObjects.TileSprite[];
  private readonly veilDrift = WEATHER_FX.veilLayers.map(() => ({ x: 0, y: 0 }));
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly clip: Phaser.GameObjects.Graphics;
  private readonly unsubscribe: () => void;
  private params: WeatherFxParams | null = null;
  private weather: WeatherState | null = null;
  private enabled: boolean;
  /** Screen scale of the particles: 1 / zoom, read when each one is born. */
  private zk = 1;
  private slant = 0;
  private emitted = { rain: -1, splash: -1, snow: -1 };
  private slot = -1;
  private strike: Strike | null = null;
  private thunderAtMs: number | null = null;
  private flashMs: number | null = null;
  private flashPower = 1;
  private lightScale = Number.NaN;

  constructor(
    private readonly scene: Phaser.Scene,
    map: { readonly width: number; readonly height: number },
    private readonly seed: number,
    private readonly light: AmbientLight | null,
    private readonly sound: WeatherAudio | null,
  ) {
    generateWeatherArt(scene);
    const r = WEATHER_FX.rain;
    const s = WEATHER_FX.snow;
    this.rain = scene.add
      .particles(0, 0, WEATHER_KEYS.rain, {
        emitting: false,
        lifespan: { min: r.lifeMs[0], max: r.lifeMs[1] },
        angle: { onEmit: () => 90 - this.slant + (Math.random() - 0.5) * 3 },
        speed: { onEmit: () => lerp(r.speed, Math.random()) * this.zk },
        rotate: { onEmit: () => -this.slant },
        scale: { onEmit: () => (0.75 + Math.random() * 0.4) * this.zk },
        // Fades in out of the air and out just before the ground: no pop at either end.
        alpha: { onUpdate: (_p, _k, t) => Math.min(1, t * 6, (1 - t) * 4) },
        emitZone: { type: 'random', source: this.rainZone, quantity: 1 },
      })
      .setDepth(PARTICLE_DEPTH);
    this.splash = scene.add
      .particles(0, 0, WEATHER_KEYS.splash, {
        emitting: false,
        lifespan: { min: 200, max: 320 },
        scale: { onUpdate: (_p, _k, t) => (0.4 + t * 0.9) * this.zk },
        alpha: { onUpdate: (_p, _k, t) => (1 - t) * 0.8 },
        emitZone: { type: 'random', source: this.splashZone, quantity: 1 },
      })
      .setDepth(PARTICLE_DEPTH);
    this.snow = scene.add
      .particles(0, 0, WEATHER_KEYS.snow, {
        emitting: false,
        lifespan: { min: s.lifeMs[0], max: s.lifeMs[1] },
        angle: { min: 86, max: 94 },
        speed: { onEmit: () => lerp(s.speed, Math.random()) * this.zk },
        // The flake is round: its rotation only carries the sway phase.
        rotate: { min: 0, max: 360 },
        scale: { onEmit: () => (0.28 + Math.random() * 0.42) * this.zk },
        alpha: { onUpdate: (_p, _k, t) => Math.min(1, t * 5, (1 - t) * 3) * 0.92 },
        emitZone: { type: 'random', source: this.snowZone, quantity: 1 },
      })
      .setDepth(PARTICLE_DEPTH);
    this.veils = WEATHER_FX.veilLayers.map((_, i) =>
      scene.add
        .tileSprite(0, 0, veilSize(scene.scale.width), veilSize(scene.scale.height), WEATHER_KEYS.fog)
        .setOrigin(0, 0)
        .setDepth(VEIL_DEPTH + i)
        .setVisible(false),
    );
    // Rain, snow and veil stay over the map, never over the void beyond it.
    this.clip = mapClip(scene, map.width, map.height);
    const mask = this.clip.createGeometryMask();
    for (const o of [this.rain, this.splash, this.snow, ...this.veils]) o.setMask(mask);
    this.flash = scene.add.rectangle(0, 0, 1, 1, FLASH_COLOR).setOrigin(0, 0).setBlendMode(Phaser.BlendModes.ADD).setDepth(FLASH_DEPTH).setVisible(false);
    this.enabled = settingsStore.getState().weatherFx;
    this.unsubscribe = settingsStore.subscribe((st) => {
      if (st.weatherFx !== this.enabled) this.setEnabled(st.weatherFx);
    });
  }

  /** The weather now (SeasonDirector onWeather: on change and on fade steps). */
  setWeather(w: WeatherState, s: SeasonState): void {
    this.weather = w;
    this.params = weatherFxParams(w, s);
    for (const v of this.veils) v.setTint(this.params.veilTint);
    this.emitted = { rain: -1, splash: -1, snow: -1 };
    this.syncSound();
  }

  /** The display toggle: off clears the particles, the veil, the flash, the dimming and the sound. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.emitted = { rain: -1, splash: -1, snow: -1 };
      this.syncSound();
      return;
    }
    for (const e of [this.rain, this.splash, this.snow]) e.stop().killAll();
    for (const v of this.veils) v.setVisible(false);
    this.flash.setVisible(false);
    this.flashMs = null;
    this.thunderAtMs = null;
    this.setLight(1);
    this.sound?.stop();
  }

  /** Per frame: `realMs` since the last frame, `gameMs` the match clock (lightning is seeded on it). */
  update(realMs: number, gameMs: number): void {
    const p = this.params;
    if (!this.enabled || !p) return;
    const cam = this.scene.cameras.main;
    const view = liveView(cam);
    this.zk = 1 / cam.zoom;
    this.slant = WEATHER_FX.rain.slantDeg * (0.35 + 0.65 * p.wind);
    this.updateRain(p, view);
    this.updateSnow(p, view);
    this.updateVeil(p, view, realMs);
    this.updateLightning(p, view, realMs, gameMs);
    this.sound?.update(realMs);
  }

  private updateRain(p: WeatherFxParams, view: ViewRect): void {
    const r = WEATHER_FX.rain;
    const drops = p.kind === 'rain' ? Math.round(p.rate) : 0;
    const splashes = Math.round(drops * r.splashShare);
    this.retune(this.rain, 'rain', drops - splashes, (r.lifeMs[0] + r.lifeMs[1]) / 2);
    this.retune(this.splash, 'splash', splashes, 260);
    if (drops === 0) return;
    // Born anywhere a streak can fall into view from: above it, and upwind.
    const fall = (lerp(r.speed, 0.5) * this.zk * lerp(r.lifeMs, 0.5)) / 1000;
    const dx = fall * Math.sin(this.slant * DEG);
    this.rainZone.setTo(view.x - dx - 20 * this.zk, view.y - fall * 0.8, view.width + dx + 40 * this.zk, view.height + fall * 0.8);
    this.splashZone.setTo(view.x, view.y, view.width, view.height);
  }

  private updateSnow(p: WeatherFxParams, view: ViewRect): void {
    const s = WEATHER_FX.snow;
    const flakes = p.kind === 'snow' ? Math.round(p.rate) : 0;
    this.retune(this.snow, 'snow', flakes, (s.lifeMs[0] + s.lifeMs[1]) / 2);
    if (flakes > 0) {
      const drift = s.driftPx * p.wind * 7 * this.zk;
      this.snowZone.setTo(view.x - drift, view.y - 60 * this.zk, view.width + drift, view.height + 60 * this.zk);
    }
    if (this.snow.getAliveParticleCount() === 0) return;
    // Each flake drifts with the wind and sways on its own phase (its rotation).
    const drift = s.driftPx * p.wind * this.zk;
    const sway = s.swayPx * this.zk;
    const t = performance.now() * 0.0016;
    this.snow.forEachAlive((f) => {
      f.velocityX = drift + Math.sin(t + f.rotation * 7) * sway;
    }, this);
  }

  private updateVeil(p: WeatherFxParams, view: ViewRect, realMs: number): void {
    const show = p.fogAlpha > 0.004;
    const cam = this.scene.cameras.main;
    const w = veilSize(this.scene.scale.width);
    const h = veilSize(this.scene.scale.height);
    WEATHER_FX.veilLayers.forEach((layer, i) => {
      const v = this.veils[i];
      const d = this.veilDrift[i];
      if (!v || !d) return;
      v.setVisible(show);
      if (!show) return;
      if (v.width !== w || v.height !== h) v.setSize(w, h);
      d.x += (layer.driftX * realMs) / 1000;
      d.y += (layer.driftY * realMs) / 1000;
      // Screen-sized, pattern locked to the ground (like the cloud shadows) and drifting on top.
      const x = view.x - VEIL_PAD * this.zk;
      const y = view.y - VEIL_PAD * this.zk;
      v.setAlpha(Math.min(1, p.fogAlpha * layer.share * 1.25))
        .setScale(this.zk / VEIL_RES)
        .setPosition(x, y)
        .setTileScale(layer.scale * cam.zoom * VEIL_RES, layer.scale * cam.zoom * VEIL_RES);
      v.tilePositionX = x / layer.scale + d.x;
      v.tilePositionY = y / layer.scale + d.y;
    });
  }

  private updateLightning(p: WeatherFxParams, view: ViewRect, realMs: number, gameMs: number): void {
    const slot = strikeSlot(gameMs);
    if (slot !== this.slot) {
      const fresh = this.slot === -1;
      this.slot = slot;
      const s = p.lightningEveryMs === null ? null : strikeIn(this.seed, slot, p.storm);
      // On the first look (a load mid-slot) a strike already past is skipped, not replayed.
      this.strike = s && !(fresh && s.atMs < gameMs) ? s : null;
    }
    const s = this.strike;
    if (s && gameMs >= s.atMs) {
      this.strike = null;
      this.flashMs = 0;
      this.flashPower = s.power;
      this.thunderAtMs = gameMs + s.thunderDelayMs;
    }
    if (this.thunderAtMs !== null && gameMs >= this.thunderAtMs) {
      this.sound?.thunder(this.flashPower);
      this.thunderAtMs = null;
    }
    let boost = 0;
    if (this.flashMs !== null) {
      const a = flashAlpha(this.flashMs, this.flashPower);
      this.flashMs += realMs;
      if (a <= 0 && this.flashMs > WEATHER_FX.lightning.flashMs) this.flashMs = null;
      this.flash.setVisible(a > 0);
      if (a > 0) this.flash.setPosition(view.x, view.y).setScale(view.width, view.height).setAlpha(a);
      boost = a * WEATHER_FX.lightning.lightBoost;
    } else if (this.flash.visible) this.flash.setVisible(false);
    this.setLight(p.ambientScale * (1 + boost));
  }

  /** Emitter timing for about `alive` particles; touched only when the wanted count moves. */
  private retune(e: Phaser.GameObjects.Particles.ParticleEmitter, key: keyof WeatherFxSystem['emitted'], alive: number, lifeMs: number): void {
    if (this.emitted[key] === alive) return;
    this.emitted[key] = alive;
    const em = emission(alive, lifeMs);
    if (!em) {
      // The last drops fall out on their own.
      e.stop();
      return;
    }
    e.maxAliveParticles = Math.min(WEATHER.maxDrops, Math.ceil(alive * 1.15) + 2);
    e.setFrequency(em.frequency, em.quantity);
    if (!e.emitting) e.start();
  }

  private setLight(k: number): void {
    if (Math.abs(k - this.lightScale) < 0.002) return;
    this.lightScale = k;
    this.light?.setAmbientScale(k);
  }

  private syncSound(): void {
    const w = this.weather;
    if (!w || !this.enabled || !this.params) return;
    const rain = weatherWeight(w, 'rain') * 0.7 + weatherWeight(w, 'storm');
    this.sound?.set(rain, this.params.wind);
  }

  destroy(): void {
    this.unsubscribe();
    this.light?.setAmbientScale(1);
    this.sound?.stop();
    for (const o of [this.rain, this.splash, this.snow, this.flash, ...this.veils]) o.destroy();
    this.clip.destroy();
  }
}

/** The map's diamond (grown by EDGE_TILES), as an off-list graphics for a geometry mask. */
function mapClip(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Graphics {
  const e = EDGE_TILES;
  const corners = [
    { tx: -e, ty: -e },
    { tx: w + e, ty: -e },
    { tx: w + e, ty: h + e },
    { tx: -e, ty: h + e },
  ].map((t) => {
    const s = tileToScreen(t);
    return new Phaser.Math.Vector2(s.sx, s.sy);
  });
  const g = scene.make.graphics({}, false);
  g.fillStyle(0xffffff, 1);
  g.fillPoints(corners, true);
  return g;
}

function veilSize(screenPx: number): number {
  return Math.ceil((screenPx + VEIL_PAD * 2) * VEIL_RES);
}

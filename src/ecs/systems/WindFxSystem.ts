import type Phaser from 'phaser';
import { WIND } from '../../config/visual';
import type { SeasonState } from '../../game/seasons';
import type { WeatherState } from '../../game/weather';
import { autumnWeight, leafRate, windDirection, windStrength, type WindDir } from '../../game/wind';
import { LEAF_KEY, generateLeafArt } from '../../iso/art/leafArt';
import { clearSceneWind, setSceneWind } from '../../iso/art/lighting/IsoLightPipeline';
import { liveView } from '../../iso/liveView';
import type { TileMap } from '../../map/TileMap';
import { settingsStore } from '../../ui/settings';
import { LeafSpawner, leafVelocity, pickIndex, unitHash } from './wind/leafPlan';
import { LeafLayer } from './wind/LeafLayer';
import type { FogLike } from './wildlife/wildlifeView';

/** What `window.__wind('stats')` reports. */
export interface WindStats {
  readonly strength: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly autumn: number;
  readonly leaves: number;
  readonly spawnedLastSec: number;
  readonly bytes: number;
  readonly on: boolean;
}

const CLEAR: WeatherState = { current: 'clear', previous: 'clear', fade: 1 };

/**
 * The wind in the live match (M40), render only: publishes the wind strength
 * of the weather (fading with it) and the match's direction to the lit
 * pipelines every frame, so a storm bends the forest harder (the sway is
 * always on, like the cloud shadows), and drops autumn leaves from the
 * deciduous crowns the viewer sees right now. The leaves belong to the
 * "Időjárás-effektek" toggle (settings `weatherFx`). Reads the forest, the fog
 * and the weather; never writes the ECS or touches the game RNG.
 */
export class WindFxSystem {
  private readonly dir: WindDir;
  private readonly spawner = new LeafSpawner(WIND.leaves.max, WIND.leaves.maxPerFrame);
  private readonly unsubscribe: () => void;
  private layer: LeafLayer | null = null;
  private weather: WeatherState = CLEAR;
  private autumn = 0;
  private strength = 0;
  private enabled: boolean;
  private devOn = true;
  /** The last wind handed to the pipelines (published again only on change). */
  private published = Number.NaN;
  /** Spawn counter: picks the tree and the point in its crown. */
  private k = 0;
  /** When the seen leaf trees below were collected (scene ms; NaN: never). */
  private treesAt = Number.NaN;
  /** The view's seen leaf trees, collected on a spawning frame and reused for `treeCacheMs`. */
  private readonly cy: number[] = [];
  private readonly cw: number[] = [];
  private readonly bx: number[] = [];
  private readonly by: number[] = [];
  private readonly recent: { t: number; n: number }[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly trees: { forEachLeafTree: TileMap['forEachLeafTree'] },
    private readonly fog: FogLike,
    seed: number,
  ) {
    this.dir = windDirection(seed);
    this.enabled = settingsStore.getState().weatherFx;
    this.unsubscribe = settingsStore.subscribe((st) => {
      if (st.weatherFx === this.enabled) return;
      this.enabled = st.weatherFx;
      if (!st.weatherFx) this.clearLeaves();
    });
  }

  /** Weather and season (MatchWeather onClimate, on change and on fade steps). */
  setClimate(w: WeatherState, s: SeasonState): void {
    this.weather = w;
    this.autumn = autumnWeight(s);
  }

  /** Dev only (window.__wind('off' | 'on')), for the perf baseline: off publishes no bend and clears the leaves. */
  setDevEnabled(on: boolean): void {
    if (this.devOn === on) return;
    this.devOn = on;
    if (!on) this.clearLeaves();
  }

  /**
   * Per frame, with the real (unscaled) frame time: the leaves are particles,
   * which Phaser moves in real time, and the sway clock is real time too, so
   * the spawn rate, drift and spin follow real time and match the crowns at
   * any game speed. A paused scene does not call this.
   */
  update(realDeltaMs: number): void {
    this.strength = this.devOn ? windStrength(this.weather) : 0;
    this.publish();
    const leaves = this.enabled && this.devOn;
    const layer = this.layer;
    if (layer) {
      const v = leafVelocity(this.dir, this.strength);
      layer.setWind(v.vx, v.vy);
      layer.update(this.scene.time.now / 1000, realDeltaMs, this.scene.cameras.main.zoom);
    }
    if (!leaves) return;
    const alive = layer?.alive() ?? 0;
    const n = this.spawner.step(realDeltaMs, leafRate(this.autumn, this.strength, this.weather), alive);
    this.tally(n > 0 ? this.spawn(n) : 0);
  }

  /** The bend the shaders read; the sway itself is never switched off. */
  private publish(): void {
    if (this.strength === this.published) return;
    this.published = this.strength;
    setSceneWind(this.scene, { strength: this.strength, dir: this.dir });
  }

  /** Drops up to `n` leaves from the seen leaf trees in view; returns how many fell. */
  private spawn(n: number): number {
    const { cy, cw, bx, by } = this;
    const now = this.scene.time.now;
    if (!(now - this.treesAt < WIND.leaves.treeCacheMs)) {
      this.treesAt = now;
      cy.length = cw.length = bx.length = by.length = 0;
      this.trees.forEachLeafTree(liveView(this.scene.cameras.main), WIND.leaves.viewMarginPx, (x, crownY, crownW, ttx, tty, baseY) => {
        if (!this.fog.isVisible(ttx, tty)) return;
        bx.push(x);
        cy.push(crownY);
        cw.push(crownW);
        by.push(baseY);
      });
    }
    if (bx.length === 0) return 0;
    const layer = (this.layer ??= this.build());
    const v = leafVelocity(this.dir, this.strength);
    layer.setWind(v.vx, v.vy);
    for (let i = 0; i < n; i++) {
      const k = this.k++;
      const j = pickIndex(bx.length, k);
      const w = cw[j] ?? 0;
      // A point in the crown box: crown width across, a third of it up and down.
      const x = (bx[j] ?? 0) + (unitHash(k, 1) - 0.5) * w;
      const y = (cy[j] ?? 0) + (unitHash(k, 2) - 0.5) * w * 0.6;
      layer.emit(x, y, by[j] ?? y);
    }
    return n;
  }

  private build(): LeafLayer {
    generateLeafArt(this.scene);
    return new LeafLayer(this.scene);
  }

  private tally(n: number): void {
    const t = this.scene.time.now;
    if (n > 0) this.recent.push({ t, n });
    while (this.recent.length > 0 && t - (this.recent[0]?.t ?? t) > 1000) this.recent.shift();
  }

  private clearLeaves(): void {
    this.layer?.clear();
    this.recent.length = 0;
  }

  /** Dev (window.__wind('stats')). */
  stats(): WindStats {
    const tm = this.scene.textures;
    const src = tm.exists(LEAF_KEY) ? tm.get(LEAF_KEY).source[0] : undefined;
    let spawned = 0;
    for (const r of this.recent) spawned += r.n;
    return {
      strength: this.strength,
      dirX: this.dir.x,
      dirY: this.dir.y,
      autumn: this.autumn,
      leaves: this.layer?.alive() ?? 0,
      spawnedLastSec: spawned,
      bytes: src ? src.width * src.height * 4 : 0,
      on: this.devOn,
    };
  }

  /** Frees the leaves and hands the scene back the default wind (the next match starts calm). */
  destroy(): void {
    this.unsubscribe();
    clearSceneWind(this.scene);
    this.layer?.destroy();
    this.layer = null;
    this.recent.length = 0;
  }
}

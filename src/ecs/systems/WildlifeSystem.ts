import type Phaser from 'phaser';
import { WILDLIFE } from '../../config/visualWildlife';
import { birdFactor, startleTiles } from '../../game/birds';
import { createHerd, deerPose, stepHerd, type Herd } from '../../game/herd';
import type { SeasonState } from '../../game/seasons';
import type { WeatherState } from '../../game/weather';
import { nearestPassable, placeHerds, ringTiles, type WildlifeMap } from '../../game/wildlife';
import { ART_SCALE } from '../../iso/art/canvas';
import { LightManager, lit } from '../../iso/art/lighting/LightManager';
import { DEER_KEY, deerArt, deerFramesLeft, pumpDeerArt, readyDeerFrame, releaseDeerArt, type DeerArtHandle } from '../../iso/art/units/DeerArt';
import { deerFrameIndex, deerGeometry, deerSheetBytes } from '../../iso/art/units/deerSheet';
import { headingSlot } from '../../iso/art/units/layout';
import { WILDLIFE_KEYS, generateWildlifeArt } from '../../iso/art/wildlifeArt';
import { screenToTile, tileToScreen, type TileCoord } from '../../iso/coordinates';
import { liveView, type ViewRect } from '../../iso/liveView';
import { settingsStore } from '../../ui/settings';
import type { EcsWorld } from '../world';
import { BirdLayer } from './wildlife/BirdLayer';
import { FishJumpLayer } from './wildlife/FishJumpLayer';
import { deerVisible, inView, lerpColor, mapHasSea, scanWater, threatsNear, tileUnder, viewTileBox, type FogLike, type TileBox } from './wildlife/wildlifeView';

/** A deer stands on its tile like a unit (renderDepth: tile depth + 0.3, interpolated along the step). */
const DEER_DEPTH_OFFSET = 0.3;
/** Water scans skipped on an unchanged view before one re-check (8 × WILDLIFE.scanMs = 2 s of game time). */
const WATER_RECHECK = 8;
const NO_STARTLES: TileCoord[] = [];

interface DeerSprite {
  readonly sprite: Phaser.GameObjects.Sprite;
  unlight: (() => void) | null;
  /** Pose of the last drawn frame (a jump off a just-built tile is hidden for one frame). */
  lastTx: number;
  lastTy: number;
}

/** A pose this far (tiles) from the last drawn one is a relocation, not a step: skip that frame. */
const JUMP_TILES = 1.5;

export interface WildlifeStats {
  herds: number;
  deer: number;
  shownDeer: number;
  flights: number;
  jumps: number;
  deerFramesPainted: number;
  bytes: number;
}

/**
 * The living world (M38), render only: deer herds grazing and fleeing,
 * crow and gull flights and jumping fish. Nothing here is an ECS entity or
 * part of a save; it reads the units, the map and the fog, never writes
 * them. Behaviour runs on game time (pause freezes it, game speed scales
 * it); only what the viewer sees right now is drawn. The display toggle
 * (settings `wildlife`) stops all work and hides everything.
 */
export class WildlifeSystem {
  private herds: Herd[] | null = null;
  private art: DeerArtHandle | null = null;
  private readonly deerSprites = new Map<object, DeerSprite>();
  private birds: BirdLayer | null = null;
  private fish: FishJumpLayer | null = null;
  private readonly hasSea: boolean;
  /** Cached per scan (every WILDLIFE.scanMs of game time). */
  private threats: TileCoord[][] = [];
  private fishTiles: TileCoord[] = [];
  private seaTile: TileCoord | null = null;
  private startles: TileCoord[] = [];
  private scanMs = Infinity;
  /** The water scan runs on the frame after the threat scan, so no single frame carries both. */
  private waterDue = false;
  /** View tile box of the last water scan: while the camera stays on it, the cached result is kept. */
  private waterBox: TileBox | null = null;
  /** Skipped water scans; after WATER_RECHECK the box is scanned again (fog may have cleared, a unit reached the shore). */
  private waterSkips = 0;
  /** Each unit's tile at the last threat scan: only a unit that arrived on a new tile startles crows. */
  private unitTiles = new Map<object, number>();
  private nextUnitTiles = new Map<object, number>();
  private winter = 0;
  private tint = 0xffffff;
  private factor = 1;
  private wasOn = false;
  private shownDeer = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
    private readonly map: WildlifeMap,
    private readonly fog: FogLike,
    private readonly seed: number,
    /**
     * The herds' keep-away points, read once on the first enabled update
     * (a getter: a new match spawns its town centres after this is built).
     */
    keepAway: readonly TileCoord[] | (() => readonly TileCoord[]),
    private readonly enabled: () => boolean = () => settingsStore.getState().wildlife,
  ) {
    this.hasSea = mapHasSea(map);
    this.keepAwaySource = keepAway;
  }

  private readonly keepAwaySource: readonly TileCoord[] | (() => readonly TileCoord[]);
  private keepAway: readonly TileCoord[] = [];

  /** The herds, placed on first use from the seed, the map and the keep-away points. */
  private placed(): Herd[] {
    if (this.herds) return this.herds;
    const src = this.keepAwaySource;
    this.keepAway = typeof src === 'function' ? src() : src;
    this.herds = placeHerds(this.map, this.seed, this.keepAway).map((p) => createHerd(p, this.seed));
    return this.herds;
  }

  /** Weather and season (MatchWeather onClimate): fewer birds in winter, none in storm or snow. */
  setClimate(w: WeatherState, s: SeasonState): void {
    this.factor = birdFactor(w, s);
  }

  /** Snow on the ground, 0..1 (SeasonDirector onSnow): greyer winter coats. */
  setWinter(amount: number): void {
    this.winter = amount;
    this.tint = lerpColor(0xffffff, WILDLIFE.winterTint, amount);
    for (const d of this.deerSprites.values()) d.sprite.setTint(this.tint);
  }

  /** Per frame: `gameDeltaMs` (speed-scaled, 0 while paused) drives everything; `realDeltaMs` is unused for now. */
  update(gameDeltaMs: number, _realDeltaMs: number): void {
    if (!this.enabled()) {
      if (this.wasOn) this.hideAll();
      this.wasOn = false;
      return;
    }
    this.wasOn = true;
    const herds = this.placed();
    if (!this.birds) {
      generateWildlifeArt(this.scene);
      this.birds = new BirdLayer(this.scene, this.seed);
      this.fish = new FishJumpLayer(this.scene, this.seed);
    }
    const view = liveView(this.scene.cameras.main);
    this.scanMs += gameDeltaMs;
    // At most one scan part per frame: the water scan runs the frame after the threat scan.
    if (this.waterDue) {
      this.waterDue = false;
      this.scanWaterIn(view);
    } else if (this.scanMs >= WILDLIFE.scanMs) {
      this.scanMs = 0;
      this.scan(herds, view);
      this.waterDue = this.hasSea;
    }
    // Stepped every frame (cheap) with the scanned threats, so the deer move smoothly.
    herds.forEach((h, i) => stepHerd(h, this.map, this.threats[i] ?? [], gameDeltaMs, this.keepAway));
    this.drawDeer(herds, view);
    this.birds.update(gameDeltaMs, { view, factor: this.factor, startles: this.startles, seaInView: this.seaTile }, this.fog, view, this.scene.cameras.main.zoom);
    this.fish?.update(gameDeltaMs, this.fishTiles, this.fog);
  }

  private scan(herds: readonly Herd[], view: ViewRect): void {
    const units = [...this.world.with('unit', 'position')];
    this.threats = threatsNear(units, herds, WILDLIFE.calmTiles);
    // Crows startle when a unit steps onto a forest-edge tile, not while it stands there (a woodcutter
    // at work): only units whose tile changed since the last scan count. Only units the viewer sees,
    // on screen, startle crows (a hidden scout must not give itself away).
    const arrived: TileCoord[] = [];
    const next = this.nextUnitTiles;
    next.clear();
    for (const u of units) {
      const key = Math.floor(u.position.tx) * 65536 + Math.floor(u.position.ty);
      next.set(u, key);
      const prev = this.unitTiles.get(u);
      if (prev === undefined || prev === key || u.dying || !this.fog.isVisible(u.position.tx, u.position.ty)) continue;
      const s = tileToScreen(u.position);
      if (inView(view, s.sx, s.sy, 0)) arrived.push(u.position);
    }
    this.nextUnitTiles = this.unitTiles;
    this.unitTiles = next;
    this.startles = arrived.length > 0 ? startleTiles(arrived, this.map) : NO_STARTLES;
  }

  private scanWaterIn(view: ViewRect): void {
    const box = viewTileBox(view, this.map.width, this.map.height);
    const b = this.waterBox;
    const same = b !== null && b.x0 === box.x0 && b.y0 === box.y0 && b.x1 === box.x1 && b.y1 === box.y1;
    if (same && ++this.waterSkips < WATER_RECHECK) return;
    this.waterSkips = 0;
    const r = scanWater(this.map, this.fog, view);
    this.fishTiles = r.fish;
    this.seaTile = r.sea;
    this.waterBox = box;
  }

  private drawDeer(herds: readonly Herd[], view: ViewRect): void {
    // At most one bake step per frame, only once a deer is in sight.
    let ready: boolean | null = null;
    const baked = this.art !== null;
    let shown = 0;
    for (const h of herds) {
      for (const d of h.deer) {
        const pose = deerPose(d);
        const entry = this.deerSprites.get(d);
        if (!deerVisible(this.fog, pose, view) || !(ready ??= this.ensureArt())) {
          if (entry?.sprite.visible) entry.sprite.setVisible(false);
          continue;
        }
        const art = this.art!;
        const e = entry ?? this.createDeer(d, pose.tx, pose.ty);
        const jumped = e.sprite.visible && Math.hypot(pose.tx - e.lastTx, pose.ty - e.lastTy) > JUMP_TILES;
        e.lastTx = pose.tx;
        e.lastTy = pose.ty;
        if (jumped) {
          // Moved off a tile that was just built on: no one-frame teleport on screen.
          e.sprite.setVisible(false);
          continue;
        }
        const { slot, flip } = headingSlot(pose.facing);
        const f = readyDeerFrame(deerFrameIndex(d.stag, slot, pose.anim, pose.frame));
        const s = tileToScreen(pose);
        if (String(e.sprite.frame.name) !== String(f)) e.sprite.setFrame(f).setOrigin(0.5, art.originY[f] ?? 0.8);
        e.sprite
          .setFlipX(flip)
          .setPosition(s.sx, s.sy)
          .setDepth(pose.tx + pose.ty + DEER_DEPTH_OFFSET)
          .setVisible(true);
        shown++;
      }
    }
    this.shownDeer = shown;
    if (baked && shown > 0 && deerFramesLeft() > 0) pumpDeerArt(this.scene, WILDLIFE.paintBudgetMs);
  }

  /** The deer texture: baked in steps on the first sighting (null until done, the deer stay hidden). */
  private ensureArt(): boolean {
    if (this.art && this.scene.textures.exists(DEER_KEY)) return true;
    this.art = deerArt(this.scene, WILDLIFE.paintBudgetMs);
    return this.art !== null;
  }

  private createDeer(d: object, tx: number, ty: number): DeerSprite {
    const sprite = lit(this.scene.add.sprite(0, 0, DEER_KEY, 0))
      .setScale(1 / ART_SCALE)
      .setTint(this.tint);
    // Cast shadow along the sun, like a unit's (the soft contact shadow is baked into the frames).
    const unlight = LightManager.of(this.scene)?.attachCaster(sprite, DEER_KEY) ?? null;
    const e = { sprite, unlight, lastTx: tx, lastTy: ty };
    this.deerSprites.set(d, e);
    return e;
  }

  private hideAll(): void {
    for (const d of this.deerSprites.values()) d.sprite.setVisible(false);
    this.shownDeer = 0;
    this.birds?.clear();
    this.fish?.clear();
  }

  /**
   * The poses of the deer walking or running now (M39 snow prints), read
   * only. Nothing before the herds are placed or while the display toggle is off.
   */
  forEachMovingDeer(fn: (key: object, tx: number, ty: number, running: boolean) => void): void {
    if (!this.herds || !this.wasOn) return;
    for (const h of this.herds) {
      for (const d of h.deer) {
        const pose = deerPose(d);
        if (pose.anim === 'walk' || pose.anim === 'run') fn(d, pose.tx, pose.ty, pose.anim === 'run');
      }
    }
  }

  /** Test and dev view of the state. */
  debugState(): { herds: readonly Herd[]; shownDeer: number; winter: number; factor: number } {
    return { herds: this.herds ?? [], shownDeer: this.shownDeer, winter: this.winter, factor: this.factor };
  }

  /** Dev (window.__wildlife('stats')). */
  stats(): WildlifeStats {
    const herds = this.herds ?? [];
    const tm = this.scene.textures;
    let bytes = this.art ? deerSheetBytes(deerGeometry()) : 0;
    for (const key of Object.values(WILDLIFE_KEYS)) {
      if (!tm.exists(key)) continue;
      const src = tm.get(key).source[0];
      if (src) bytes += src.width * src.height * 4;
    }
    return {
      herds: herds.length,
      deer: herds.reduce((n, h) => n + h.deer.length, 0),
      shownDeer: this.shownDeer,
      flights: this.birds?.active ?? 0,
      jumps: this.fish?.active ?? 0,
      deerFramesPainted: this.art ? this.art.painted.reduce((n, p) => n + p, 0) : 0,
      bytes,
    };
  }

  /**
   * Dev (window.__wildlife('herd')): moves the herd nearest the view onto
   * passable tiles around the seen tile closest to the view centre, so a
   * check or a perf run can force deer into sight. False when none fits.
   */
  debugBringHerd(): boolean {
    const herds = this.placed();
    const cam = this.scene.cameras.main;
    const v = liveView(cam);
    const c = tileUnder(screenToTile({ sx: (v.x + v.right) / 2, sy: (v.y + v.bottom) / 2 }));
    // A seen spot near the view centre, out of flee range of every unit where it can, so the herd stays put.
    const units = [...this.world.with('unit', 'position')].filter((u) => !u.dying).map((u) => u.position);
    let home: TileCoord | null = null;
    let best = -Infinity;
    for (let r = 0; r <= 16; r++) {
      for (const t of ringTiles(c.tx, c.ty, r)) {
        if (!this.map.isPassable(t.tx, t.ty) || !this.seenAround(t, 2)) continue;
        const near = units.reduce((m, u) => Math.min(m, Math.hypot(u.tx - t.tx, u.ty - t.ty)), Infinity);
        const score = Math.min(near, WILDLIFE.fleeTiles + 2) * 100 - r;
        if (score > best) {
          best = score;
          home = t;
        }
      }
    }
    if (!home) return false;
    const at = home;
    const herd = [...herds].sort((a, b) => Math.hypot(a.home.tx - at.tx, a.home.ty - at.ty) - Math.hypot(b.home.tx - at.tx, b.home.ty - at.ty))[0];
    if (!herd) return false;
    herd.home = { tx: at.tx, ty: at.ty };
    herd.alarm = null;
    const taken = new Set<number>();
    for (const d of herd.deer) {
      const t = nearestPassable(this.map, at.tx, at.ty, 2, taken);
      if (!t) continue;
      taken.add(t.ty * this.map.width + t.tx);
      d.tx = d.fromTx = t.tx;
      d.ty = d.fromTy = t.ty;
      d.progress = 1;
      d.state = 'graze';
      d.timerMs = 4000;
      d.goal = null;
    }
    return true;
  }

  /** Every tile within `r` of `t` seen now (so a whole herd placed there shows). */
  private seenAround(t: TileCoord, r: number): boolean {
    for (let y = t.ty - r; y <= t.ty + r; y++) for (let x = t.tx - r; x <= t.tx + r; x++) if (!this.fog.isVisible(x, y)) return false;
    return true;
  }

  destroy(): void {
    for (const d of this.deerSprites.values()) {
      d.unlight?.();
      d.sprite.destroy();
    }
    this.deerSprites.clear();
    this.birds?.destroy();
    this.fish?.destroy();
    // The small generateWildlifeArt textures (a few KB) stay for the next match, like the weather art.
    // The deer sheet is match art: dropped with the match (a new match bakes it again on first sight).
    // Unconditional: a match that ends mid-bake has the sheet registered before `art` is set.
    releaseDeerArt(this.scene);
  }
}

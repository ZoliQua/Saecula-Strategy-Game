import type Phaser from 'phaser';
import { TRACKS, WORK_FX } from '../../config/visualTracks';
import {
  advanceTrail,
  dustLook,
  groundCover,
  newCursor,
  printsOn,
  raisesDust,
  screenDir,
  trailKindOf,
  wakeAlpha,
  wakeScale,
  type GroundCover,
  type Mark,
  type TrailCursor,
} from '../../game/tracks';
import type { WeatherState } from '../../game/weather';
import { WorkGate, workLookOf, strikesBetween, type WorkNode } from '../../game/workFx';
import { TRAIL_KEYS, generateTrailArt } from '../../iso/art/trailArt';
import { tileToScreen, type TileCoord } from '../../iso/coordinates';
import { liveView, type ViewRect } from '../../iso/liveView';
import { FX_KEYS } from '../../iso/textures';
import { isSea, type TerrainId } from '../../map/TerrainTypes';
import type { Entity } from '../components';
import type { EcsWorld } from '../world';
import { RowEmitters } from './combatFx/RowEmitters';
import { renderScreenPos, type Renderable } from './renderPlacement';
import { PrintLayer } from './trails/PrintLayer';
import { drawnTile, markShown, movingNow, wakeTint, workPoint, type TrailStats } from './trails/trailView';
import { WakeLayer } from './trails/WakeLayer';
import { WorkLayer } from './trails/WorkLayer';
import { animPhase, unitAnimState } from './unitAnim';
import type { FogLike } from './wildlife/wildlifeView';

interface Cursors {
  /** Prints or wake marks. */
  readonly main: TrailCursor;
  /** Dust puffs (land) or bow spray (ship). */
  readonly extra: TrailCursor;
}

type WorkNodeAt = WorkNode & { readonly position: TileCoord };

interface Layers {
  readonly prints: PrintLayer;
  readonly wake: WakeLayer;
  readonly work: WorkLayer;
  readonly dust: RowEmitters;
  readonly snowDust: RowEmitters;
}

/** Puffs behind the hooves and wheels (world px behind the drawn point). */
const DUST_BACK_PX = 4;
const CLEAR: WeatherState = { current: 'clear', previous: 'clear', fade: 1 };

/**
 * Traces of movement and work (M39), render only: ship wakes and bow spray,
 * dust behind riders and carts, prints in the snow (deer included) and the
 * chips, flecks, leaves, chaff and splashes of work. Reads the units, the
 * map, the fog and the deer; never writes them, never touches the game RNG.
 * Marks age on game time (pause freezes them, speed scales them); only what
 * the viewer sees right now, in the camera view, gets a trace.
 */
export class TrailFxSystem {
  private layers: Layers | null = null;
  private readonly cursors = new Map<Entity, Cursors>();
  private deerCursors = new WeakMap<object, TrailCursor>();
  private readonly gate = new WorkGate(WORK_FX.everyMs, WORK_FX.maxPerFrame);
  private readonly nodes = new Map<number, WorkNodeAt>();
  private readonly marks: Mark[] = [];
  private readonly unsubscribe: () => void;
  private gameMs = 0;
  private fogMs = 0;
  private nodeMs = Infinity;
  private lastNow: number | null = null;
  private snow = 0;
  private weather: WeatherState = CLEAR;
  private on = true;
  /** Emissions per render frame in the last second (stats). */
  private readonly recent: { t: number; dust: number; bursts: number }[] = [];
  private frameDust = 0;
  private frameSpray = 0;
  private frameBursts = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
    private readonly map: { getTile(tx: number, ty: number): TerrainId; readonly width: number; readonly height: number },
    private readonly fog: FogLike,
    private readonly deer: { forEachMovingDeer(fn: (key: object, tx: number, ty: number, running: boolean) => void): void },
  ) {
    this.unsubscribe = world.with('unit').onEntityRemoved.subscribe((e) => {
      this.cursors.delete(e);
      this.gate.forget(e);
    });
  }

  /** Snow on the ground, 0..1 (SeasonDirector onSnow). */
  setSnow(amount: number): void {
    this.snow = amount;
  }

  /** Weather (MatchWeather onClimate): rain, storm and snowfall wet the ground (no dust). */
  setClimate(w: WeatherState): void {
    this.weather = w;
  }

  /** Dev only (window.__trails('off' | 'on')), for the perf baseline: off hides everything and skips all work. */
  setDevEnabled(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    if (!on) this.teardown();
  }

  private build(): Layers {
    generateTrailArt(this.scene);
    const puff = (tint: number, alpha: number): RowEmitters =>
      new RowEmitters(() =>
        this.scene.add.particles(0, 0, FX_KEYS.dust, {
          emitting: false,
          lifespan: { min: 650, max: 1100 },
          speedX: { min: -9, max: 9 },
          speedY: { min: -11, max: -3 },
          scaleX: { start: 0.22, end: 0.62 },
          scaleY: { start: 0.16, end: 0.42 },
          alpha: { start: alpha, end: 0 },
          tint,
        }),
      );
    return {
      prints: new PrintLayer(this.scene, this.fog),
      wake: new WakeLayer(this.scene, this.fog),
      work: new WorkLayer(this.scene),
      dust: puff(TRACKS.dust.tint, 0.5),
      snowDust: puff(TRACKS.dust.snowTint, 0.65),
    };
  }

  update(gameDeltaMs: number): void {
    if (!this.on) return;
    const L = (this.layers ??= this.build());
    this.gameMs += gameDeltaMs;
    this.fogMs += gameDeltaMs;
    const recheck = this.fogMs >= TRACKS.fogRecheckMs;
    if (recheck) this.fogMs = 0;
    L.prints.recheck = L.wake.recheck = recheck;
    L.prints.update(this.gameMs);
    L.wake.update(this.gameMs);
    L.prints.recheck = L.wake.recheck = false;

    const view = liveView(this.scene.cameras.main);
    const cover = groundCover(this.snow, this.weather);
    this.frameDust = 0;
    this.frameSpray = 0;
    this.frameBursts = 0;
    this.movers(L, view, cover);
    this.deerPrints(L, view, cover);
    this.nodeMs += gameDeltaMs;
    if (this.nodeMs >= WORK_FX.nodeScanMs) {
      this.nodeMs = 0;
      this.scanNodes();
    }
    this.workBursts(L, view);
    this.tally();
  }

  private movers(L: Layers, view: ViewRect, cover: GroundCover): void {
    const marks = this.marks;
    const prints = printsOn(cover);
    const dust = dustLook(cover);
    const tint = wakeTint(this.snow);
    for (const e of this.world.with('unit', 'position', 'movable')) {
      if (e.dying || !movingNow(e)) {
        this.cursors.delete(e);
        continue;
      }
      // The cheap fog test first; the drawn point (an allocation) only for seen units.
      const seen = this.fog.isVisible(Math.round(e.position.tx), Math.round(e.position.ty));
      const s = seen ? renderScreenPos(e as Renderable) : null;
      if (!s || !markShown(this.fog, e.position.tx, e.position.ty, view, s.sx, s.sy)) {
        // Out of sight: the trail reseeds when it shows again (no line across the gap).
        this.cursors.delete(e);
        continue;
      }
      let c = this.cursors.get(e);
      if (!c) this.cursors.set(e, (c = { main: newCursor(), extra: newCursor() }));
      const type = e.unit.unitType;
      const kind = trailKindOf(type);
      const at = drawnTile(e);
      const next = e.movable.path[0] ?? e.position;
      const dir = screenDir(next.tx - e.position.tx, next.ty - e.position.ty);
      if (kind === 'wake') {
        const scale = wakeScale(type);
        const step = tileToScreen({ tx: next.tx - e.position.tx, ty: next.ty - e.position.ty });
        const tiles = Math.hypot(next.tx - e.position.tx, next.ty - e.position.ty) || 1;
        const shipPxPerSec = (e.movable.speed * Math.hypot(step.sx, step.sy)) / tiles;
        const alpha = wakeAlpha(e.movable.speed);
        marks.length = 0;
        advanceTrail(c.main, at.tx, at.ty, TRACKS.wake.spacingTiles, marks);
        for (const m of marks) {
          const p = tileToScreen(m);
          const back = TRACKS.wake.sternPx * scale;
          L.wake.mark(this.gameMs, p.sx - dir.x * back, p.sy - dir.y * back, dir, shipPxPerSec, scale, alpha, tint, { tx: Math.round(m.tx), ty: Math.round(m.ty) });
        }
        marks.length = 0;
        advanceTrail(c.extra, at.tx, at.ty, TRACKS.wake.sprayEveryTiles, marks);
        for (const m of marks) {
          const p = tileToScreen(m);
          const fwd = TRACKS.wake.bowPx * scale;
          if (this.frameSpray >= TRACKS.wake.sprayMaxPerFrame) break;
          L.wake.spray(p.sx + dir.x * fwd, p.sy + dir.y * fwd);
          this.frameSpray++;
        }
        continue;
      }
      if (isSea(this.map.getTile(e.position.tx, e.position.ty))) continue;
      // The cursors always advance, so a season edge mid-walk starts prints at once without a line back.
      marks.length = 0;
      advanceTrail(c.main, at.tx, at.ty, TRACKS.spacing[kind], marks);
      if (prints) for (const m of marks) L.prints.spawn(this.gameMs, kind, m, dir);
      if (!raisesDust(type)) continue;
      marks.length = 0;
      advanceTrail(c.extra, at.tx, at.ty, TRACKS.dust.everyTiles, marks);
      if (!dust) continue;
      const pool = dust === 'snow' ? L.snowDust : L.dust;
      for (const m of marks) {
        if (this.frameDust >= TRACKS.dust.maxPerFrame) break;
        const p = tileToScreen(m);
        pool.emitParticleAt(p.sx - dir.x * DUST_BACK_PX, p.sy - dir.y * DUST_BACK_PX - 1, 1);
        this.frameDust++;
      }
    }
  }

  private deerPrints(L: Layers, view: ViewRect, cover: GroundCover): void {
    const on = printsOn(cover);
    const marks = this.marks;
    this.deer.forEachMovingDeer((key, tx, ty) => {
      const s = tileToScreen({ tx, ty });
      if (!markShown(this.fog, tx, ty, view, s.sx, s.sy)) {
        this.deerCursors.delete(key);
        return;
      }
      let c = this.deerCursors.get(key);
      if (!c) this.deerCursors.set(key, (c = newCursor()));
      const dir = screenDir(tx - c.lastTx, ty - c.lastTy);
      marks.length = 0;
      advanceTrail(c, tx, ty, TRACKS.spacing.deer, marks);
      if (on) for (const m of marks) L.prints.spawn(this.gameMs, 'deer', m, dir);
    });
  }

  private scanNodes(): void {
    this.nodes.clear();
    for (const n of this.world.with('resourceNode', 'position')) {
      if (n.id === undefined) continue;
      const fp = n.building?.footprint;
      const position = fp ? { tx: n.position.tx + (fp.width - 1) / 2, ty: n.position.ty + (fp.height - 1) / 2 } : n.position;
      this.nodes.set(n.id, {
        type: n.resourceNode.type,
        ...(n.resourceNode.sea ? { sea: true } : {}),
        ...(n.building?.type === 'farm' ? { farm: true } : {}),
        position,
      });
    }
  }

  private workBursts(L: Layers, view: ViewRect): void {
    const now = this.scene.time.now;
    const prev = this.lastNow ?? now;
    this.lastNow = now;
    this.gate.beginFrame();
    for (const e of this.world.with('gatherer', 'unit', 'position')) {
      const id = e.gatherer.targetNodeId;
      if (id === undefined || e.dying || e.buildCommand || e.repairIntent) continue;
      const node = this.nodes.get(id);
      if (!node) continue;
      const look = workLookOf(e.unit.unitType, node);
      if (!look || unitAnimState(e, now).anim !== 'work') continue;
      if (strikesBetween(prev, now, animPhase(e.id)) === 0) continue;
      if (!this.fog.isVisible(Math.round(e.position.tx), Math.round(e.position.ty))) continue;
      const s = renderScreenPos(e as Renderable);
      if (!markShown(this.fog, e.position.tx, e.position.ty, view, s.sx, s.sy) || !this.gate.allow(e, now)) continue;
      const p = workPoint(s, node.position, e.position, look);
      L.work.burst(look, p.x, p.y);
      this.frameBursts++;
    }
  }

  private tally(): void {
    const t = this.scene.time.now;
    if (this.frameDust > 0 || this.frameBursts > 0) this.recent.push({ t, dust: this.frameDust, bursts: this.frameBursts });
    while (this.recent.length > 0 && t - (this.recent[0]?.t ?? t) > 1000) this.recent.shift();
  }

  /** Dev (window.__trails('stats')). */
  stats(): TrailStats {
    const tm = this.scene.textures;
    let bytes = 0;
    for (const key of Object.values(TRAIL_KEYS)) {
      if (!tm.exists(key)) continue;
      const src = tm.get(key).source[0];
      if (src) bytes += src.width * src.height * 4;
    }
    let dust = 0;
    let bursts = 0;
    for (const r of this.recent) {
      dust += r.dust;
      bursts += r.bursts;
    }
    return {
      prints: this.layers?.prints.count ?? 0,
      wakes: this.layers?.wake.count ?? 0,
      dust,
      bursts,
      cover: groundCover(this.snow, this.weather),
      bytes,
      on: this.on,
    };
  }

  private teardown(): void {
    const L = this.layers;
    this.layers = null;
    if (L) {
      L.prints.destroy();
      L.wake.destroy();
      L.work.destroy();
      L.dust.destroy();
      L.snowDust.destroy();
    }
    this.cursors.clear();
    this.deerCursors = new WeakMap();
    this.recent.length = 0;
    this.lastNow = null;
  }

  destroy(): void {
    this.unsubscribe();
    this.teardown();
    this.nodes.clear();
  }
}

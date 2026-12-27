import { BIRDS } from '../config/visualWildlife';
import { tileToScreen, type TileCoord } from '../iso/coordinates';
import type { ViewRect } from '../iso/liveView';
import { createRng } from '../map/random';
import { TERRAIN } from '../map/TerrainTypes';
import type { SeasonState } from './seasons';
import type { WeatherState } from './weather';
import { wildlifeSeed, type WildlifeMap } from './wildlife';

export type BirdKind = 'crow' | 'gull';

/** One flock's flight, in world px. `ageMs` is advanced by the caller. */
export interface Flight {
  kind: BirdKind;
  birds: { ox: number; oy: number; phase: number }[];
  path: 'cross' | 'circle';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  r: number;
  altitude: number;
  ageMs: number;
  lifeMs: number;
  /** Startle flocks climb from the ground; other flights fly at full altitude from the start. */
  rises: boolean;
}

export interface BirdInput {
  view: ViewRect;
  factor: number;
  startles: readonly TileCoord[];
  seaInView: TileCoord | null;
  active: number;
}

/** 0 in storm and snow, thinner in winter, otherwise 1. */
export function birdFactor(w: WeatherState, s: SeasonState): number {
  const dominant = w.fade >= 0.5 ? w.current : w.previous;
  if (dominant === 'storm' || dominant === 'snow') return 0;
  return s.current === 'winter' ? BIRDS.winterFactor : 1;
}

/** Fog visibility of a tile: floors the coordinates and is false outside the map. */
export function visibleAt(
  fog: { isVisible(tx: number, ty: number): boolean; readonly width?: number; readonly height?: number },
  tx: number,
  ty: number,
): boolean {
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  if (!(x >= 0) || !(y >= 0)) return false;
  if ((fog.width !== undefined && x >= fog.width) || (fog.height !== undefined && y >= fog.height)) return false;
  return fog.isVisible(x, y);
}

/** Unit tiles that are passable and have a forest tile among their 8 neighbours. */
export function startleTiles(units: readonly TileCoord[], map: WildlifeMap): TileCoord[] {
  const out: TileCoord[] = [];
  for (const unit of units) {
    const u = { tx: Math.floor(unit.tx), ty: Math.floor(unit.ty) };
    if (!map.isPassable(u.tx, u.ty)) continue;
    let forest = false;
    for (let dy = -1; dy <= 1 && !forest; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = u.tx + dx;
        const y = u.ty + dy;
        if ((dx || dy) && x >= 0 && y >= 0 && x < map.width && y < map.height && map.getTile(x, y) === TERRAIN.forest) {
          forest = true;
          break;
        }
      }
    }
    if (forest) out.push(u);
  }
  return out;
}

const EDGE_MARGIN = 48;
const RISE_MS = 1500;
const CIRCLE_SQUASH = 0.5;

export class BirdPlanner {
  private readonly rng: () => number;
  private clockMs = 0;
  private remaining: number;
  private readonly bucketFired = new Map<string, number>();

  constructor(seed: number) {
    this.rng = createRng(wildlifeSeed(seed) ^ 0xb1d5);
    this.remaining = this.range(BIRDS.passEveryMs);
  }

  private range(r: readonly [number, number] | readonly number[]): number {
    const a = r[0] ?? 0;
    const b = r[1] ?? a;
    return a + this.rng() * (b - a);
  }

  private flock(spread: number): Flight['birds'] {
    const count = BIRDS.flock[0] + Math.floor(this.rng() * (BIRDS.flock[1] - BIRDS.flock[0] + 1));
    const birds: Flight['birds'] = [];
    for (let i = 0; i < count; i++) {
      // Spread evenly across the flock's width with a little jitter, so birds do not pile into one blot.
      const slot = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      const ox = (slot * 0.8 + (this.rng() * 2 - 1) * 0.2) * spread;
      birds.push({ ox, oy: (this.rng() * 2 - 1) * spread * 0.6, phase: Math.floor(this.rng() * 4) });
    }
    return birds;
  }

  /** Advances the clock; returns the flights spawned this step. */
  update(dtMs: number, input: BirdInput): Flight[] {
    this.clockMs += dtMs;
    const out: Flight[] = [];
    const room = (): boolean => input.active + out.length < BIRDS.maxFlocks;

    for (const t of input.startles) {
      if (!room() || input.factor <= 0) break;
      const zone = BIRDS.startleZoneTiles;
      const key = `${Math.floor(t.tx / zone)},${Math.floor(t.ty / zone)}`;
      const last = this.bucketFired.get(key);
      if (last !== undefined && this.clockMs - last < BIRDS.startleCooldownMs) continue;
      // The roll (and a rejection) uses up the zone cooldown, so thin seasons are not re-rolled every frame.
      this.bucketFired.set(key, this.clockMs);
      // Fewer startled flocks in thin seasons: accept with probability `factor`.
      if (this.rng() >= input.factor) continue;
      out.push(this.startleFlight(t, input.view));
    }

    if (input.factor > 0) {
      this.remaining -= dtMs * input.factor;
      if (this.remaining <= 0 && room()) {
        this.remaining = this.range(BIRDS.passEveryMs);
        out.push(input.seaInView ? this.gullCircle(input.seaInView) : this.crowCross(input.view));
      }
    }
    return out;
  }

  private altitude(): number {
    return this.range(BIRDS.altitude);
  }

  private startleFlight(t: TileCoord, view: ViewRect): Flight {
    const s = tileToScreen(t);
    const x0 = s.sx;
    const y0 = s.sy;
    // Fly out at a shallow upward angle, far enough to leave the view.
    const dir = this.rng() < 0.5 ? -1 : 1;
    const ang = -(0.15 + this.rng() * 0.5);
    const dx = Math.cos(ang) * dir;
    const dy = Math.sin(ang);
    const reach = Math.hypot(view.width, view.height) + EDGE_MARGIN * 2;
    let len = reach;
    for (let step = 50; step < reach * 2; step += 50) {
      const px = x0 + dx * step;
      const py = y0 + dy * step;
      if (px < view.x - EDGE_MARGIN || px > view.right + EDGE_MARGIN || py < view.y - EDGE_MARGIN || py > view.bottom + EDGE_MARGIN) {
        len = step;
        break;
      }
    }
    return {
      kind: 'crow',
      birds: this.flock(BIRDS.startleSpreadPx),
      path: 'cross',
      x0,
      y0,
      x1: x0 + dx * len,
      y1: y0 + dy * len,
      cx: x0,
      cy: y0,
      r: 0,
      altitude: this.altitude(),
      ageMs: 0,
      lifeMs: (len / BIRDS.flySpeedPx) * 1000,
      rises: true,
    };
  }

  private crowCross(view: ViewRect): Flight {
    const horizontal = this.rng() < 0.7;
    const fwd = this.rng() < 0.5;
    const along = this.rng();
    let x0: number, y0: number, x1: number, y1: number;
    const across = this.rng();
    if (horizontal) {
      x0 = fwd ? view.x - EDGE_MARGIN : view.right + EDGE_MARGIN;
      x1 = fwd ? view.right + EDGE_MARGIN : view.x - EDGE_MARGIN;
      y0 = view.y + along * view.height;
      y1 = view.y + across * view.height;
    } else {
      y0 = fwd ? view.y - EDGE_MARGIN : view.bottom + EDGE_MARGIN;
      y1 = fwd ? view.bottom + EDGE_MARGIN : view.y - EDGE_MARGIN;
      x0 = view.x + along * view.width;
      x1 = view.x + across * view.width;
    }
    return {
      kind: 'crow',
      birds: this.flock(BIRDS.crossSpreadPx),
      path: 'cross',
      x0,
      y0,
      x1,
      y1,
      cx: x0,
      cy: y0,
      r: 0,
      altitude: this.altitude(),
      ageMs: 0,
      lifeMs: (Math.hypot(x1 - x0, y1 - y0) / BIRDS.flySpeedPx) * 1000,
      rises: false,
    };
  }

  private gullCircle(sea: TileCoord): Flight {
    const s = tileToScreen(sea);
    // The circle's ground point sits `altitude` below the sea tile, so the drawn gulls circle over the water.
    const altitude = this.altitude();
    return {
      kind: 'gull',
      birds: this.flock(0.25).map((b, i) => ({ ox: b.ox, oy: b.oy, phase: (b.phase + i) % 4 })),
      path: 'circle',
      x0: s.sx,
      y0: s.sy,
      x1: s.sx,
      y1: s.sy,
      cx: s.sx,
      cy: s.sy + altitude,
      r: this.range(BIRDS.gullRadiusPx),
      altitude,
      ageMs: 0,
      lifeMs: BIRDS.gullCircleMs * 2,
      rises: false,
    };
  }
}

export interface FlightPoint {
  x: number;
  y: number;
  groundX: number;
  groundY: number;
  frame: number;
  flip: boolean;
}

/** World position of bird `bird` of flight `f` now. Ground point = shadow, `altitude` below the bird. */
export function flightPoint(f: Flight, bird: number): FlightPoint {
  const b = f.birds[bird] ?? { ox: 0, oy: 0, phase: 0 };
  const alt = f.rises ? f.altitude * Math.min(1, f.ageMs / RISE_MS) : f.altitude;
  const frame = (((Math.floor(f.ageMs / BIRDS.flapFrameMs) + b.phase) % 4) + 4) % 4;
  let gx: number;
  let gy: number;
  let flip: boolean;
  if (f.path === 'circle') {
    // ox, oy in [-0.25, 0.25]: phase spread round the ring, small radial variation inside it.
    const ang = (f.ageMs / BIRDS.gullCircleMs) * Math.PI * 2 + b.ox * 8 + bird * 0.9;
    const rr = f.r * (1 - Math.abs(b.oy) * 0.8);
    gx = f.cx + Math.cos(ang) * rr;
    gy = f.cy + Math.sin(ang) * rr * CIRCLE_SQUASH;
    flip = Math.sin(ang) > 0;
  } else {
    const t = f.lifeMs > 0 ? Math.min(1, f.ageMs / f.lifeMs) : 1;
    gx = f.x0 + (f.x1 - f.x0) * t + b.ox;
    gy = f.y0 + (f.y1 - f.y0) * t + b.oy;
    flip = f.x1 < f.x0;
  }
  return { x: gx, y: gy - alt, groundX: gx, groundY: gy, frame, flip };
}

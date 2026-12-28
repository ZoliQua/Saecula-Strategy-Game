import { CAVALRY_CLASS, isNavalType } from '../config/balance';
import { TRACKS } from '../config/visualTracks';
import type { UnitType } from '../types';
import type { Weather, WeatherState } from './weather';

export type PrintKind = 'foot' | 'hoof' | 'wheel' | 'deer';
export type TrailKind = 'wake' | PrintKind;
export type GroundCover = 'snow' | 'wet' | 'dry';

/** Which trace a unit leaves while moving. */
export function trailKindOf(type: UnitType): Exclude<TrailKind, 'deer'> {
  if (isNavalType(type)) return 'wake';
  if (type === 'trade_cart' || type === 'cannon') return 'wheel';
  if (CAVALRY_CLASS.includes(type) || type === 'king') return 'hoof';
  return 'foot';
}

/** Mounted units and carts kick up dust; the cannon and foot units do not. */
export function raisesDust(type: UnitType): boolean {
  return CAVALRY_CLASS.includes(type) || type === 'king' || type === 'trade_cart';
}

/** Wake size of a ship; a naval type missing from the table takes the transport's. */
export function wakeScale(type: UnitType): number {
  const size = TRACKS.wake.size;
  return size[type] ?? size['transport'] ?? 0.85;
}

/** The weather that currently counts (the same rule as the birds). */
export function dominantWeather(w: WeatherState): Weather {
  return w.fade >= 0.5 ? w.current : w.previous;
}

/** Ground state: snow-covered, wet (rain, storm, snowfall) or dry. */
export function groundCover(snow: number, w: WeatherState): GroundCover {
  if (snow >= TRACKS.snowMin) return 'snow';
  const d = dominantWeather(w);
  return d === 'rain' || d === 'storm' || d === 'snow' ? 'wet' : 'dry';
}

export function printsOn(cover: GroundCover): boolean {
  return cover === 'snow';
}

export function dustLook(cover: GroundCover): 'dust' | 'snow' | null {
  if (cover === 'dry') return 'dust';
  return cover === 'snow' ? 'snow' : null;
}

export interface TrailCursor {
  lastTx: number;
  lastTy: number;
  carry: number;
  side: 1 | -1;
  started: boolean;
}

export function newCursor(): TrailCursor {
  return { lastTx: 0, lastTy: 0, carry: 0, side: 1, started: false };
}

/** A fractional tile point on the drawn path. */
export interface Mark {
  readonly tx: number;
  readonly ty: number;
  readonly side: 1 | -1;
}

const EPS = 1e-9;

/**
 * Appends a mark every `spacingTiles` walked since the last call, interpolated
 * along the segment, with alternating sides. The first call only seeds the
 * cursor; a step longer than `TRACKS.jumpTiles` reseeds it without marks.
 */
export function advanceTrail(
  c: TrailCursor,
  tx: number,
  ty: number,
  spacingTiles: number,
  out: Mark[],
): void {
  if (!c.started) {
    c.started = true;
    c.lastTx = tx;
    c.lastTy = ty;
    c.carry = 0;
    return;
  }
  const dx = tx - c.lastTx;
  const dy = ty - c.lastTy;
  const dist = Math.hypot(dx, dy);
  if (dist > TRACKS.jumpTiles) {
    c.lastTx = tx;
    c.lastTy = ty;
    c.carry = 0;
    return;
  }
  if (dist === 0) return;
  // A bad spacing would loop forever and a NaN distance would poison the carry.
  if (!(spacingTiles > 0) || !Number.isFinite(spacingTiles) || !Number.isFinite(dist)) {
    if (!Number.isFinite(dist)) {
      c.lastTx = tx;
      c.lastTy = ty;
      c.carry = 0;
    }
    return;
  }
  let t = spacingTiles - c.carry;
  while (t <= dist + EPS) {
    const k = Math.min(t / dist, 1);
    out.push({ tx: c.lastTx + dx * k, ty: c.lastTy + dy * k, side: c.side });
    c.side = c.side === 1 ? -1 : 1;
    t += spacingTiles;
  }
  c.carry = Math.max(0, dist - (t - spacingTiles));
  c.lastTx = tx;
  c.lastTy = ty;
}

/**
 * Pool-pressure alpha factor for a mark `rank` spawns old in a pool capped at
 * `max`: 1 up to `TRACKS.pressureFrom × max`, then linear down to 0 at `max`.
 */
export function pressureFade(rank: number, max: number): number {
  const from = TRACKS.pressureFrom * max;
  if (rank <= from) return 1;
  return Math.max(0, (max - rank) / (max - from));
}

/** `start` until `fadeFrom × life`, then linear down to 0 at `lifeMs`; 0 after. */
export function trackAlpha(ageMs: number, lifeMs: number, start: number): number {
  if (ageMs >= lifeMs) return 0;
  const from = TRACKS.fadeFrom * lifeMs;
  if (ageMs <= from) return start;
  return start * (1 - (ageMs - from) / (lifeMs - from));
}

/** Wake brightness by speed (tiles/s). */
export function wakeAlpha(speedTilesPerSec: number): number {
  const a = speedTilesPerSec / TRACKS.wake.refSpeed;
  return Math.min(1, Math.max(TRACKS.wake.minAlpha, a));
}

/** Unit-length screen vector of a tile delta; straight down for a zero delta. */
export function screenDir(dtx: number, dty: number): { x: number; y: number } {
  const x = (dtx - dty) * 32;
  const y = (dtx + dty) * 16;
  const len = Math.hypot(x, y);
  return len === 0 ? { x: 0, y: 1 } : { x: x / len, y: y / len };
}

/** Perpendicular offset of `px` to one side, flattened onto the iso ground (y halved). */
export function sideOffset(
  dir: { x: number; y: number },
  px: number,
  side: 1 | -1,
): { x: number; y: number } {
  return { x: -dir.y * px * side, y: dir.x * px * side * 0.5 };
}

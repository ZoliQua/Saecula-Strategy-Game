import { WILDLIFE } from '../config/visualWildlife';
import type { TileCoord } from '../iso/coordinates';
import { createRng } from '../map/random';
import { directionFromDelta, type Direction } from '../types';
import { nearestPassable, relocateHome, wildlifeSeed, type HerdHome, type HerdPlan, type WildlifeMap } from './wildlife';

export type DeerState = 'graze' | 'idle' | 'wander' | 'flee' | 'calm';
export type DeerAnim = 'graze' | 'walk' | 'run';

export interface Deer {
  readonly stag: boolean;
  /** The tile it stands on, or is moving to. */
  tx: number;
  ty: number;
  fromTx: number;
  fromTy: number;
  /** 0..1 from `from` to `(tx, ty)`; 1 means arrived. */
  progress: number;
  facing: Direction;
  state: DeerState;
  /** Time left in graze / idle / calm. */
  timerMs: number;
  goal: HerdHome | null;
  /** Graze: ms spent in the state (drives the head up/down frame). */
  animMs: number;
  /** Tiles walked or run in the current state (drives the walk and run frames). */
  walked: number;
}

export interface Herd {
  readonly index: number;
  home: HerdHome;
  readonly deer: Deer[];
  alarm: TileCoord | null;
  alarmMs: number;
  /** Game time until a failed home relocation is tried again. */
  homeRetryMs: number;
  readonly rng: () => number;
}

/** Next-state weights for a deer whose timer ran out (a deer outside homeRadius always wanders). */
const WEIGHTS = { graze: 0.55, idle: 0.2, wander: 0.25 } as const;

const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

function range(rng: () => number, r: readonly [number, number]): number {
  return r[0] + rng() * (r[1] - r[0]);
}

export function createHerd(plan: HerdPlan, seed: number): Herd {
  const rng = createRng(wildlifeSeed(seed) + 7919 * (plan.index + 1));
  const deer: Deer[] = plan.members.map((m) => ({
    stag: m.stag,
    tx: m.tx,
    ty: m.ty,
    fromTx: m.tx,
    fromTy: m.ty,
    progress: 1,
    facing: 'S',
    state: 'graze',
    timerMs: range(rng, WILDLIFE.grazeMs),
    goal: null,
    animMs: 0,
    walked: 0,
  }));
  return { index: plan.index, home: plan.home, deer, alarm: null, alarmMs: 0, homeRetryMs: 0, rng };
}

/** A step is legal onto a passable tile; a diagonal also needs both orthogonal neighbours passable. */
function canStep(map: WildlifeMap, tx: number, ty: number, dx: number, dy: number): boolean {
  if (!map.isPassable(tx + dx, ty + dy)) return false;
  if (dx !== 0 && dy !== 0) return map.isPassable(tx + dx, ty) && map.isPassable(tx, ty + dy);
  return true;
}

function setState(d: Deer, state: DeerState, timerMs: number): void {
  d.state = state;
  d.timerMs = timerMs;
  d.animMs = 0;
  d.walked = 0;
  d.goal = null;
}

function startStep(d: Deer, dx: number, dy: number): void {
  d.fromTx = d.tx;
  d.fromTy = d.ty;
  d.tx += dx;
  d.ty += dy;
  d.progress = 0;
  d.facing = directionFromDelta(dx, dy);
}

/** The flee step that most increases the distance from `from`, or null. */
function fleeStep(map: WildlifeMap, d: Deer, from: TileCoord): readonly [number, number] | null {
  let best: readonly [number, number] | null = null;
  let bestDist = Math.hypot(d.tx - from.tx, d.ty - from.ty);
  for (const n of NEIGHBOURS) {
    if (!canStep(map, d.tx, d.ty, n[0], n[1])) continue;
    const dist = Math.hypot(d.tx + n[0] - from.tx, d.ty + n[1] - from.ty);
    if (dist > bestDist + 1e-9) {
      bestDist = dist;
      best = n;
    }
  }
  return best;
}

/** The step that most reduces the distance to `goal`, or null (arrived or boxed in). */
function wanderStep(map: WildlifeMap, d: Deer, goal: HerdHome): readonly [number, number] | null {
  let best: readonly [number, number] | null = null;
  let bestDist = Math.hypot(d.tx - goal.tx, d.ty - goal.ty);
  for (const n of NEIGHBOURS) {
    if (!canStep(map, d.tx, d.ty, n[0], n[1])) continue;
    const dist = Math.hypot(d.tx + n[0] - goal.tx, d.ty + n[1] - goal.ty);
    if (dist < bestDist - 1e-9) {
      bestDist = dist;
      best = n;
    }
  }
  return best;
}

/**
 * Moves the deer `dtMs` along its steps at `speed` tiles/s, picking each next step with
 * `choose` once the current one is done. Leftover distance carries across steps, so the
 * result does not depend on how time is sliced. Returns false when `choose` found no step.
 */
function advance(d: Deer, speed: number, dtMs: number, choose: () => readonly [number, number] | null): boolean {
  let dist = (speed * dtMs) / 1000;
  while (dist > 1e-9) {
    if (d.progress >= 1) {
      const step = choose();
      if (!step) return false;
      startStep(d, step[0], step[1]);
    }
    const len = Math.hypot(d.tx - d.fromTx, d.ty - d.fromTy);
    const need = (1 - d.progress) * len;
    const used = Math.min(dist, need);
    d.progress = used >= need ? 1 : d.progress + used / len;
    d.walked += used;
    dist -= used;
  }
  return true;
}

function nextState(herd: Herd, d: Deer): void {
  const far = Math.hypot(d.tx - herd.home.tx, d.ty - herd.home.ty) > WILDLIFE.homeRadius;
  const roll = herd.rng();
  if (far || roll >= WEIGHTS.graze + WEIGHTS.idle) {
    setState(d, 'wander', 0);
    return;
  }
  if (roll < WEIGHTS.graze) setState(d, 'graze', range(herd.rng, WILDLIFE.grazeMs));
  else setState(d, 'idle', range(herd.rng, WILDLIFE.idleMs));
}

function pickGoal(herd: Herd, map: WildlifeMap): HerdHome | null {
  const r = WILDLIFE.homeRadius;
  for (let i = 0; i < 12; i++) {
    const tx = herd.home.tx + Math.round((herd.rng() * 2 - 1) * r);
    const ty = herd.home.ty + Math.round((herd.rng() * 2 - 1) * r);
    if (Math.hypot(tx - herd.home.tx, ty - herd.home.ty) <= r && map.isPassable(tx, ty)) return { tx, ty };
  }
  return null;
}

function nearestThreat(deer: readonly Deer[], threats: readonly TileCoord[]): { t: TileCoord; dist: number } | null {
  let best: { t: TileCoord; dist: number } | null = null;
  for (const t of threats) {
    for (const d of deer) {
      const dist = Math.hypot(d.tx - t.tx, d.ty - t.ty);
      if (!best || dist < best.dist) best = { t, dist };
    }
  }
  return best;
}

/**
 * Advances a herd by `dtMs`. View-only: reads the map and `threats`, never writes either.
 * (The `scanMs` setting is unused here: the threat scan is a handful of distance checks.)
 */
export function stepHerd(
  herd: Herd,
  map: WildlifeMap,
  threats: readonly TileCoord[],
  dtMs: number,
  keepAway: readonly TileCoord[],
): void {
  if (dtMs <= 0) return;

  herd.homeRetryMs = Math.max(0, herd.homeRetryMs - dtMs);
  if (!map.isPassable(herd.home.tx, herd.home.ty) && herd.homeRetryMs <= 0) {
    const moved = relocateHome(map, herd.home, keepAway);
    if (moved) herd.home = moved;
    else herd.homeRetryMs = WILDLIFE.calmMs; // back off instead of rescanning every step
  }

  // A deer whose tile became impassable jumps to the nearest free one.
  for (const d of herd.deer) {
    if (!map.isPassable(d.tx, d.ty)) {
      const t = nearestPassable(map, d.tx, d.ty, WILDLIFE.relocateRadius * 2);
      if (t) {
        d.tx = d.fromTx = t.tx;
        d.ty = d.fromTy = t.ty;
        d.progress = 1;
      }
    }
  }

  const near = nearestThreat(herd.deer, threats);
  if (near && near.dist < WILDLIFE.fleeTiles) {
    herd.alarm = near.t;
    herd.alarmMs = 0;
    for (const d of herd.deer) if (d.state !== 'flee') setState(d, 'flee', 0);
  } else if (near && near.dist < WILDLIFE.calmTiles && herd.alarm) {
    herd.alarm = near.t;
  }

  if (herd.alarm) {
    herd.alarmMs += dtMs;
    const calmNow = herd.alarmMs >= WILDLIFE.fleeMinMs && !(near && near.dist < WILDLIFE.calmTiles);
    if (calmNow) {
      herd.alarm = null;
      for (const d of herd.deer) if (d.state === 'flee') setState(d, 'calm', WILDLIFE.calmMs);
    }
  }

  for (const d of herd.deer) stepDeer(herd, d, map, dtMs);
}

function stepDeer(herd: Herd, d: Deer, map: WildlifeMap, dtMs: number): void {
  switch (d.state) {
    case 'flee': {
      const from = herd.alarm;
      if (from) advance(d, WILDLIFE.runTilesPerSec, dtMs, () => fleeStep(map, d, from));
      return;
    }
    case 'wander': {
      if (!d.goal) {
        d.goal = pickGoal(herd, map);
        if (!d.goal) {
          nextState(herd, d);
          if (d.state === 'wander') setState(d, 'idle', range(herd.rng, WILDLIFE.idleMs));
          return;
        }
      }
      const goal = d.goal;
      const moved = advance(d, WILDLIFE.walkTilesPerSec, dtMs, () => wanderStep(map, d, goal));
      if (!moved) setState(d, 'idle', range(herd.rng, WILDLIFE.idleMs));
      return;
    }
    default: {
      // graze, idle, calm: stand still; finish a step in progress first.
      if (d.progress < 1) advance(d, WILDLIFE.walkTilesPerSec, dtMs, () => null);
      d.animMs += d.state === 'graze' ? dtMs : 0;
      d.timerMs -= dtMs;
      if (d.timerMs > 0) return;
      if (d.state === 'calm') setState(d, 'idle', range(herd.rng, WILDLIFE.idleMs));
      else nextState(herd, d);
    }
  }
}

/** The fractional position, animation and frame to draw a deer with. */
export function deerPose(d: Deer): { tx: number; ty: number; anim: DeerAnim; frame: number; facing: Direction } {
  const tx = d.fromTx + (d.tx - d.fromTx) * d.progress;
  const ty = d.fromTy + (d.ty - d.fromTy) * d.progress;
  if (d.state === 'flee') {
    const frame = Math.floor((d.walked / WILDLIFE.runCycleTiles) * 6) % 6;
    return { tx, ty, anim: 'run', frame, facing: d.facing };
  }
  if (d.state === 'wander') {
    const frame = Math.floor((d.walked / WILDLIFE.walkCycleTiles) * 6) % 6;
    return { tx, ty, anim: 'walk', frame, facing: d.facing };
  }
  const frame = d.state === 'graze' ? Math.floor(d.animMs / WILDLIFE.grazeFrameMs) % 2 : 0;
  return { tx, ty, anim: 'graze', frame, facing: d.facing };
}

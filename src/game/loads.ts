import { LOADS } from '../config/visualCarry';
import { ANIM_FRAMES, type UnitAnim } from '../iso/art/units/layout';
import type { ResourceType, UnitType } from '../types';

/**
 * M42 — which load a carrier shows, how big, and where on its drawn frame.
 * Pure: no engine, no randomness (view only).
 */
export type LoadKind = 'wood' | 'gold' | 'berries' | 'grain' | 'fish';
export type LoadSize = 'small' | 'big';
export type LoadView = 'across' | 'along';
export type FoodSource = 'farm' | 'berries';

const KIND_ORDER: readonly LoadKind[] = ['wood', 'gold', 'berries', 'grain', 'fish'];

/** Frames in the load strip: kind × size × view. */
export const LOAD_FRAMES = KIND_ORDER.length * 2 * 2;

/** The load look of a carrier, or null when it shows none (trade carts and ships never do). */
export function loadKindOf(unitType: UnitType, carryingType: ResourceType | null, food: FoodSource): LoadKind | null {
  if (carryingType === null) return null;
  if (unitType === 'villager') {
    if (carryingType === 'wood') return 'wood';
    if (carryingType === 'gold') return 'gold';
    return food === 'farm' ? 'grain' : 'berries';
  }
  if (unitType === 'fishing_boat' && carryingType === 'food') return 'fish';
  return null;
}

/** Small up to `LOADS.bigFrom` of the capacity, big above; null when empty. */
export function loadSize(carrying: number, capacity: number): LoadSize | null {
  if (carrying <= 0) return null;
  if (capacity <= 0 || carrying / capacity > LOADS.bigFrom) return 'big';
  return 'small';
}

/**
 * Whether the drawn animation shows the load: a villager only walking or idle
 * (its hands are busy otherwise); the boat's heap lies on deck while the net
 * hauls, and sinks with the hull.
 */
export function showsLoad(unitType: UnitType, anim: UnitAnim): boolean {
  if (unitType === 'villager') return anim === 'walk' || anim === 'idle';
  if (unitType === 'fishing_boat') return anim !== 'death';
  return false;
}

/** Food look: the node being worked wins; unknown keeps the last look seen, else berries. */
export function foodSourceOf(nodeIsFarm: boolean | undefined, last: FoodSource | undefined): FoodSource {
  if (nodeIsFarm !== undefined) return nodeIsFarm ? 'farm' : 'berries';
  return last ?? 'berries';
}

export interface LoadPlace {
  /** World px from the sprite origin. */
  readonly dx: number;
  readonly dy: number;
  /** Drawn just behind the body. */
  readonly behind: boolean;
  readonly view: LoadView;
  /** Mirror the load image (the body is mirrored). */
  readonly flip: boolean;
  /** Image rotation (rad). */
  readonly rotation: number;
}

const neg = (v: number, flip: boolean): number => (flip && v !== 0 ? -v : v);

/**
 * Where the load sits on the drawn frame: heading slot `slot` (out of range → 0),
 * mirrored when `flip`, riding the stride on walk frame `i`.
 */
export function loadPlace(unitType: UnitType, slot: number, flip: boolean, anim: UnitAnim, i: number): LoadPlace {
  if (unitType === 'fishing_boat') {
    const e = LOADS.boat[slot] ?? LOADS.boat[0];
    const dx = e?.dx ?? 0;
    return { dx: neg(dx, flip), dy: e?.dy ?? 0, behind: false, view: 'across', flip, rotation: 0 };
  }
  const e = LOADS.villager[slot] ?? LOADS.villager[0];
  let dy = e?.dy ?? 0;
  let rotation = 0;
  if (anim === 'walk') {
    const n = LOADS.walkBobPx.length;
    const k = ((Math.floor(i) % n) + n) % n;
    dy -= LOADS.walkBobPx[k] ?? 0;
    rotation = LOADS.walkTiltRad * Math.sin((2 * Math.PI * i) / ANIM_FRAMES.walk);
  }
  return {
    dx: neg(e?.dx ?? 0, flip),
    dy,
    behind: e?.behind ?? false,
    view: e?.view ?? 'across',
    flip,
    rotation: neg(rotation, flip),
  };
}

/** Strip frame of a load look: kind-major, then size, then view. */
export function loadFrame(kind: LoadKind, size: LoadSize, view: LoadView): number {
  return (KIND_ORDER.indexOf(kind) * 2 + (size === 'big' ? 1 : 0)) * 2 + (view === 'along' ? 1 : 0);
}

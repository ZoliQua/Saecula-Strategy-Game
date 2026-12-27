import { WILDLIFE } from '../config/visualWildlife';
import type { TileCoord } from '../iso/coordinates';
import { createRng } from '../map/random';
import { TERRAIN, type TerrainId } from '../map/TerrainTypes';

/** The slice of MapData that wildlife needs; `MapData` satisfies it. */
export interface WildlifeMap {
  readonly width: number;
  readonly height: number;
  getTile(tx: number, ty: number): TerrainId;
  isPassable(tx: number, ty: number): boolean;
}

export interface HerdHome {
  readonly tx: number;
  readonly ty: number;
}

export interface HerdMember {
  readonly stag: boolean;
  readonly tx: number;
  readonly ty: number;
}

export interface HerdPlan {
  readonly index: number;
  readonly home: HerdHome;
  readonly members: readonly HerdMember[];
}

/** The wildlife random stream's seed for a map seed. */
export function wildlifeSeed(seed: number): number {
  return (seed ^ WILDLIFE.salt) >>> 0;
}

/** How many herds a map of this width holds. */
export function herdCountFor(width: number): number {
  if (width <= 64) return WILDLIFE.herds.small;
  if (width <= 96) return WILDLIFE.herds.medium;
  return WILDLIFE.herds.large;
}

function inside(map: WildlifeMap, tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < map.width && ty < map.height;
}

/** Tiles at Chebyshev distance exactly `r` from (tx, ty), in row order. */
export function ringTiles(tx: number, ty: number, r: number): TileCoord[] {
  if (r === 0) return [{ tx, ty }];
  const out: TileCoord[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r) out.push({ tx: tx + dx, ty: ty + dy });
    }
  }
  return out;
}

/** The nearest passable tile (ring scan, row order) not in `taken`, or null within `maxR`. */
export function nearestPassable(
  map: WildlifeMap,
  tx: number,
  ty: number,
  maxR: number,
  taken: ReadonlySet<number> = new Set(),
): TileCoord | null {
  for (let r = 0; r <= maxR; r++) {
    for (const t of ringTiles(tx, ty, r)) {
      if (map.isPassable(t.tx, t.ty) && !taken.has(t.ty * map.width + t.tx)) return t;
    }
  }
  return null;
}

function hasForestNear(map: WildlifeMap, tx: number, ty: number): boolean {
  const e = WILDLIFE.forestEdgeTiles;
  for (let y = ty - e; y <= ty + e; y++) {
    for (let x = tx - e; x <= tx + e; x++) {
      if (inside(map, x, y) && map.getTile(x, y) === TERRAIN.forest) return true;
    }
  }
  return false;
}

function roomAround(map: WildlifeMap, tx: number, ty: number): boolean {
  let n = 0;
  for (let y = ty - 2; y <= ty + 2; y++) {
    for (let x = tx - 2; x <= tx + 2; x++) if (map.isPassable(x, y)) n++;
  }
  return n >= WILDLIFE.herdSize[1];
}

/** A herd home rule without the spacing check. */
function homeOk(map: WildlifeMap, tx: number, ty: number, keepAway: readonly TileCoord[]): boolean {
  if (!inside(map, tx, ty) || map.getTile(tx, ty) !== TERRAIN.grass || !map.isPassable(tx, ty)) return false;
  for (const k of keepAway) {
    if (Math.hypot(k.tx - tx, k.ty - ty) < WILDLIFE.startClearTiles) return false;
  }
  return hasForestNear(map, tx, ty) && roomAround(map, tx, ty);
}

/**
 * Deterministic herd placement from the map seed alone (never Math.random):
 * the same tiles, seed and keep-away points always give the same plan.
 * Returns fewer herds than `herdCountFor` when tries run out; never throws.
 */
export function placeHerds(map: WildlifeMap, seed: number, keepAway: readonly TileCoord[]): HerdPlan[] {
  const rng = createRng(wildlifeSeed(seed));
  const want = herdCountFor(map.width);
  const plans: HerdPlan[] = [];
  for (let i = 0; i < WILDLIFE.placeTries && plans.length < want; i++) {
    const tx = Math.floor(rng() * map.width);
    const ty = Math.floor(rng() * map.height);
    if (!homeOk(map, tx, ty, keepAway)) continue;
    if (plans.some((p) => Math.hypot(p.home.tx - tx, p.home.ty - ty) < WILDLIFE.herdSpacingTiles)) continue;
    const [lo, hi] = WILDLIFE.herdSize;
    const size = lo + Math.floor(rng() * (hi - lo + 1));
    const taken = new Set<number>();
    const members: HerdMember[] = [];
    for (let m = 0; m < size; m++) {
      const t = nearestPassable(map, tx, ty, 4, taken);
      if (!t) break;
      taken.add(t.ty * map.width + t.tx);
      members.push({ stag: m === 0, tx: t.tx, ty: t.ty });
    }
    if (members.length < lo) continue;
    plans.push({ index: plans.length, home: { tx, ty }, members });
  }
  return plans;
}

/** A new home near a blocked one (deterministic ring scan), or null when none fits. */
export function relocateHome(map: WildlifeMap, home: HerdHome, keepAway: readonly TileCoord[]): HerdHome | null {
  for (let r = 0; r <= WILDLIFE.relocateRadius; r++) {
    for (const t of ringTiles(home.tx, home.ty, r)) {
      if (homeOk(map, t.tx, t.ty, keepAway)) return { tx: t.tx, ty: t.ty };
    }
  }
  return null;
}

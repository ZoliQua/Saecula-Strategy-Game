import { visibleAt } from '../../../game/birds';
import type { Herd } from '../../../game/herd';
import { ringTiles, type WildlifeMap } from '../../../game/wildlife';
import { screenToTile, tileToScreen, type TileCoord } from '../../../iso/coordinates';
import type { ViewRect } from '../../../iso/liveView';
import { TERRAIN, isSea } from '../../../map/TerrainTypes';
import type { EcsWorld } from '../../world';

/*
 * The wildlife's per-frame decisions (M38), pure: what is in view and
 * seen, what threatens a herd, where fish may jump and gulls circle.
 * View-only: they read the map, the fog and the units, never write them.
 */

/** The fog as wildlife reads it (FogOfWarData satisfies it). */
export interface FogLike {
  isVisible(tx: number, ty: number): boolean;
  readonly width?: number;
  readonly height?: number;
}

/** World px beyond the view edges a sprite may still show in (a deer is ~30 px tall above its feet). */
const VIEW_MARGIN_PX = 40;

/** The tile a fractional position stands on: tile (tx, ty) is centred on its integer point. */
export function tileUnder(p: TileCoord): TileCoord {
  return { tx: Math.round(p.tx), ty: Math.round(p.ty) };
}

/** True when the world point lies in the view, grown by `margin` px. */
export function inView(view: ViewRect, sx: number, sy: number, margin = VIEW_MARGIN_PX): boolean {
  return sx >= view.x - margin && sx <= view.right + margin && sy >= view.y - margin && sy <= view.bottom + margin;
}

/** A deer is drawn only on a tile the viewer sees right now (explored is not enough) and in the camera view. */
export function deerVisible(fog: FogLike, pose: TileCoord, view: ViewRect): boolean {
  const t = tileUnder(pose);
  if (!visibleAt(fog, t.tx, t.ty)) return false;
  const s = tileToScreen(pose);
  return inView(view, s.sx, s.sy);
}

/**
 * Per herd, the unit tiles inside the herd's bounding box grown by
 * `radius` (a cheap prefilter; stepHerd measures the real distance).
 */
export function threatsNear(
  units: Iterable<{ readonly position: TileCoord; readonly dying?: unknown }>,
  herds: readonly Herd[],
  radius: number,
): TileCoord[][] {
  const boxes = herds.map((h) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const d of h.deer) {
      x0 = Math.min(x0, d.tx);
      y0 = Math.min(y0, d.ty);
      x1 = Math.max(x1, d.tx);
      y1 = Math.max(y1, d.ty);
    }
    return { x0: x0 - radius, y0: y0 - radius, x1: x1 + radius, y1: y1 + radius };
  });
  const out: TileCoord[][] = herds.map(() => []);
  for (const u of units) {
    if (u.dying) continue;
    const { tx, ty } = u.position;
    boxes.forEach((b, i) => {
      if (tx >= b.x0 && tx <= b.x1 && ty >= b.y0 && ty <= b.y1) out[i]?.push({ tx, ty });
    });
  }
  return out;
}

/** The tile range a view covers (its four corners in tile space), clamped to the map. */
function viewTileBox(view: ViewRect, width: number, height: number): { x0: number; y0: number; x1: number; y1: number } {
  const corners = [
    screenToTile({ sx: view.x, sy: view.y }),
    screenToTile({ sx: view.right, sy: view.y }),
    screenToTile({ sx: view.x, sy: view.bottom }),
    screenToTile({ sx: view.right, sy: view.bottom }),
  ];
  return {
    x0: Math.max(0, Math.floor(Math.min(...corners.map((c) => c.tx)))),
    y0: Math.max(0, Math.floor(Math.min(...corners.map((c) => c.ty)))),
    x1: Math.min(width - 1, Math.ceil(Math.max(...corners.map((c) => c.tx)))),
    y1: Math.min(height - 1, Math.ceil(Math.max(...corners.map((c) => c.ty)))),
  };
}

/** The fish-school tiles (TERRAIN.fish) the viewer sees and the camera shows, in row order. */
export function fishCandidates(map: WildlifeMap, fog: FogLike, view: ViewRect): TileCoord[] {
  const out: TileCoord[] = [];
  const b = viewTileBox(view, map.width, map.height);
  for (let ty = b.y0; ty <= b.y1; ty++) {
    for (let tx = b.x0; tx <= b.x1; tx++) {
      if (map.getTile(tx, ty) !== TERRAIN.fish || !fog.isVisible(tx, ty)) continue;
      const s = tileToScreen({ tx, ty });
      if (inView(view, s.sx, s.sy, 0)) out.push({ tx, ty });
    }
  }
  return out;
}

/**
 * The seen sea tile (open water or a fish school) nearest the view
 * centre, scanning rings outward in row order: the same view always gives
 * the same tile. Null when the view shows no seen water.
 */
export function seaTileInView(map: WildlifeMap, fog: FogLike, view: ViewRect): TileCoord | null {
  const c = tileUnder(screenToTile({ sx: (view.x + view.right) / 2, sy: (view.y + view.bottom) / 2 }));
  // Half the view's extent in tiles (a tile is 64 × 32 px) reaches its corners.
  const maxR = Math.ceil(view.width / 64 + view.height / 32) + 1;
  for (let r = 0; r <= maxR; r++) {
    for (const t of ringTiles(c.tx, c.ty, r)) {
      if (t.tx < 0 || t.ty < 0 || t.tx >= map.width || t.ty >= map.height) continue;
      if (!isSea(map.getTile(t.tx, t.ty)) || !fog.isVisible(t.tx, t.ty)) continue;
      const s = tileToScreen(t);
      if (inView(view, s.sx, s.sy, 0)) return t;
    }
  }
  return null;
}

/** True when the map holds any sea tile at all (gull scans are skipped on dry maps). */
export function mapHasSea(map: WildlifeMap): boolean {
  for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) if (isSea(map.getTile(tx, ty))) return true;
  return false;
}

/** Colour `a` blended toward `b` by `t` (0..1), per channel. */
export function lerpColor(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const ch = (s: number): number => {
    const x = (a >> s) & 0xff;
    const y = (b >> s) & 0xff;
    return Math.round(x + (y - x) * k);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * The keep-away points of the herds: each standing town centre's middle
 * tile (its origin + 1). A new match gives the starts; a restored save
 * the towns that still stand, so the homes match a new match's.
 */
export function townCentres(world: EcsWorld): TileCoord[] {
  const out: TileCoord[] = [];
  for (const e of world.with('building', 'position')) {
    if (e.building.type !== 'town_center' || e.dying) continue;
    out.push({ tx: e.position.tx + 1, ty: e.position.ty + 1 });
  }
  return out;
}

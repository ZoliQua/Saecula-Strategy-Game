import { TRACKS, WORK_FX } from '../../../config/visualTracks';
import { screenDir, type GroundCover } from '../../../game/tracks';
import type { WorkLook } from '../../../game/workFx';
import type { TileCoord } from '../../../iso/coordinates';
import type { ViewRect } from '../../../iso/liveView';
import { inView, lerpColor, tileUnder } from '../wildlife/wildlifeView';

/*
 * The trails' per-frame decisions (M39), pure: whether a mark may show,
 * whether a unit is moving, where its sprite is drawn, the wake colour and
 * where a worker's tool lands. View-only: nothing here touches gameplay.
 */

/**
 * A mark shows only on a tile the viewer sees right now (explored is not
 * enough) and inside the camera view grown by `TRACKS.viewMarginPx`. The
 * tile is the one under the fractional point (tile centres sit on integer
 * points, as for the wildlife).
 */
export function markShown(
  fog: { isVisible(tx: number, ty: number): boolean },
  tx: number,
  ty: number,
  view: ViewRect,
  sx: number,
  sy: number,
): boolean {
  const t = tileUnder({ tx, ty });
  return fog.isVisible(t.tx, t.ty) && inView(view, sx, sy, TRACKS.viewMarginPx);
}

/** A unit is moving while it has a path to walk. */
export function movingNow(e: { movable?: { path: readonly unknown[] } }): boolean {
  return (e.movable?.path.length ?? 0) > 0;
}

/**
 * The fractional tile point `renderScreenPos` draws a unit at: its tile
 * lerped toward `path[0]` by the clamped progress, so marks fall under the sprite.
 */
export function drawnTile(e: { position: TileCoord; movable?: { path: readonly TileCoord[]; progress: number } }): TileCoord {
  const p = e.position;
  const next = e.movable?.path[0];
  if (!next) return { tx: p.tx, ty: p.ty };
  const t = Math.min(Math.max(e.movable?.progress ?? 0, 0), 1);
  return { tx: p.tx + (next.tx - p.tx) * t, ty: p.ty + (next.ty - p.ty) * t };
}

/**
 * Foam colour by snow on the ground: the snow weight and the cold-water
 * weight of the season grade move together, so the snow amount follows the
 * greyer winter water.
 */
export function wakeTint(snow: number): number {
  return lerpColor(TRACKS.wake.tint, TRACKS.wake.coldTint, snow);
}

/** Where a worker's tool lands: `WORK_FX.reachPx` toward the node, lifted by the look's `liftPx`. */
export function workPoint(unit: { sx: number; sy: number }, node: TileCoord, unitTile: TileCoord, look: WorkLook): { x: number; y: number } {
  const d = screenDir(node.tx - unitTile.tx, node.ty - unitTile.ty);
  return { x: unit.sx + d.x * WORK_FX.reachPx, y: unit.sy + d.y * WORK_FX.reachPx - WORK_FX.liftPx[look] };
}

/** Dev view (window.__trails('stats')): `dust` and `bursts` count emissions in the last second. */
export interface TrailStats {
  prints: number;
  wakes: number;
  dust: number;
  bursts: number;
  cover: GroundCover;
  bytes: number;
  on: boolean;
}

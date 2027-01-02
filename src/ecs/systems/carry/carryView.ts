import { LOADS, REMAINS } from '../../../config/visualCarry';
import { visibleAt } from '../../../game/birds';
import { loadFrame, loadKindOf, loadPlace, loadSize, showsLoad, type FoodSource } from '../../../game/loads';
import { darken, isLastDeathFrame, remainsEligible } from '../../../game/remains';
import { teamMaskKey } from '../../../iso/art/artKeys';
import type { TileCoord } from '../../../iso/coordinates';
import { frameContent, unitSheetLayout } from '../../../iso/art/units/layout';
import type { ResourceType, UnitType } from '../../../types';
import { tileUnder, type FogLike } from '../wildlife/wildlifeView';

/** The body sprite fields the load reads (the drawn unit frame, M42). */
export interface BodyLike {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly alpha: number;
  readonly visible: boolean;
  readonly flipX: boolean;
  readonly originY: number;
  readonly frame: { readonly name: string | number };
  readonly texture: { readonly key: string };
}

/** How one carried load is drawn this frame. */
export interface LoadLook {
  readonly frame: number;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly alpha: number;
  readonly flip: boolean;
  readonly rotation: number;
}

/** The placeholder texture a unit shows until its sheet exists. */
const PLACEHOLDER = '__DEFAULT';

/**
 * The load a carrier shows on its drawn body frame, or null: no body (in a
 * transport or a town centre), a hidden or faded body, the placeholder
 * texture, nothing carried, or an animation that hides the load. Pure.
 */
export function loadLook(
  unitType: UnitType,
  g: { readonly carryingType: ResourceType | null; readonly carrying: number; readonly capacity: number },
  food: FoodSource,
  body: BodyLike | undefined,
): LoadLook | null {
  if (!body || !body.visible || body.alpha <= 0 || body.texture.key === PLACEHOLDER) return null;
  const kind = loadKindOf(unitType, g.carryingType, food);
  const size = loadSize(g.carrying, g.capacity);
  if (kind === null || size === null) return null;
  const k = Number(body.frame.name);
  if (!Number.isFinite(k)) return null;
  const { slot, anim, i } = frameContent(unitSheetLayout(unitType), k);
  if (!showsLoad(unitType, anim)) return null;
  const p = loadPlace(unitType, slot, body.flipX, anim, i);
  return {
    frame: loadFrame(kind, size, p.view),
    x: body.x + p.dx,
    y: body.y + p.dy,
    depth: body.depth + (p.behind ? LOADS.depthBehind : LOADS.depthFront),
    alpha: body.alpha,
    flip: p.flip,
    rotation: p.rotation,
  };
}

/** A fallen unit's remains: its last death frame, where it fell (M42). */
export interface Corpse {
  readonly key: string;
  readonly maskKey: string;
  readonly frame: number;
  readonly flip: boolean;
  readonly x: number;
  readonly y: number;
  /** The body's origin at capture (each animation has its own frame box). */
  readonly originY: number;
  readonly depth: number;
  /** The tile it lies on (its fog is re-checked). */
  readonly tile: TileCoord;
  /** The owner's colour, darkened. */
  readonly team: number;
}

/**
 * The corpse a dying land unit leaves, captured the first frame its drawn body
 * shows the last frame of the fall (while the body still fades on top, so the
 * hand-over is soft), or null: not dying, a ship or the king, no or hidden
 * body, the placeholder texture, an earlier frame (or the idle frame an
 * unpainted fall falls back to), or a tile the viewer does not see now. Pure.
 */
export function corpseFrom(
  e: { readonly unit: { readonly unitType: UnitType }; readonly position: TileCoord; readonly dying?: unknown; readonly owner?: { readonly playerId: number } },
  body: BodyLike | undefined,
  fog: FogLike,
  teamColor: number,
): Corpse | null {
  if (!e.dying || !remainsEligible(e.unit.unitType)) return null;
  if (!body || !body.visible || body.texture.key === PLACEHOLDER) return null;
  const frame = Number(body.frame.name);
  if (!Number.isInteger(frame) || !isLastDeathFrame(e.unit.unitType, frame)) return null;
  const tile = tileUnder(e.position);
  if (!visibleAt(fog, tile.tx, tile.ty)) return null;
  return {
    key: body.texture.key,
    maskKey: teamMaskKey(body.texture.key),
    frame,
    flip: body.flipX,
    x: body.x,
    y: body.y,
    originY: body.originY,
    depth: body.depth - REMAINS.depthBelow,
    tile,
    team: darken(teamColor, REMAINS.teamDarken),
  };
}

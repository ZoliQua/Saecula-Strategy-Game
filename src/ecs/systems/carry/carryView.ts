import { LOADS } from '../../../config/visualCarry';
import { loadFrame, loadKindOf, loadPlace, loadSize, showsLoad, type FoodSource } from '../../../game/loads';
import { frameContent, unitSheetLayout } from '../../../iso/art/units/layout';
import type { ResourceType, UnitType } from '../../../types';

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

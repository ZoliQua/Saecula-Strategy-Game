import { tileToScreen } from '../../../iso/coordinates';
import { FORGE_LIGHT, FURNACE_LIGHT, type AnchoredLight } from '../../../iso/art/lighting/buildingLights';
import type { Entity } from '../../components';

/** The front-corner offsets (world px) of a building's forge and furnace lights: where sparks fly (M41). */
export function forgeAnchors(lights: readonly AnchoredLight[]): Array<readonly [number, number]> {
  return lights.filter((l) => l.color === FORGE_LIGHT.color || l.color === FURNACE_LIGHT.color).map((l) => [l.dx, l.dy] as const);
}

/** Screen point of a building's front corner, the origin of the painter's anchors (smoke, lights, sparks). */
export function frontCorner(e: Entity): { sx: number; sy: number } {
  const b = e.building!;
  const p = tileToScreen({
    tx: e.position!.tx + b.footprint.width - 1,
    ty: e.position!.ty + b.footprint.height - 1,
  });
  return { sx: p.sx, sy: p.sy + 16 };
}

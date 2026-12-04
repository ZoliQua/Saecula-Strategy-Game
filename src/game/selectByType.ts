import { SELECTION } from '../config/constants';
import type { Entity } from '../ecs/components';
import type { EcsWorld } from '../ecs/world';
import { tileToScreen } from '../iso/coordinates';

/** A world-space rectangle (the camera's view). */
export interface WorldView {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Same kind for select by type (M28): the unit type of a unit, the building type of a building. */
function sameKind(a: Entity, b: Entity): boolean {
  if (a.unit && b.unit) return a.unit.unitType === b.unit.unitType;
  if (a.building && b.building) return a.building.type === b.building.type;
  return false;
}

/** Where an entity sits on screen in world coordinates: a unit's tile, a building's footprint centre. */
function worldPoint(e: Entity): { sx: number; sy: number } | null {
  if (!e.position) return null;
  if (!e.building) return tileToScreen(e.position);
  const fp = e.building.footprint;
  return tileToScreen({ tx: e.position.tx + (fp.width - 1) / 2, ty: e.position.ty + (fp.height - 1) / 2 });
}

/**
 * Every own entity of the clicked one's type inside the view (M28): units by
 * unit type, buildings by building type; the dying are left out (a unit riding
 * in a ship is not in the world). Nothing for another player's entity.
 */
export function sameTypeInView(world: EcsWorld, clicked: Entity, view: WorldView, playerId: number): Entity[] {
  if (clicked.owner?.playerId !== playerId || (!clicked.unit && !clicked.building)) return [];
  const out: Entity[] = [];
  for (const e of world.with('selectable', 'position')) {
    if (e.owner?.playerId !== playerId || e.dying || !sameKind(clicked, e)) continue;
    const p = worldPoint(e);
    if (!p || p.sx < view.x || p.sx > view.x + view.width || p.sy < view.y || p.sy > view.y + view.height) continue;
    out.push(e);
  }
  return out;
}

/**
 * Tells a double click from two single ones (M28): the second of two select
 * clicks on the same entity within `SELECTION.doubleClickMs`. It keeps what was
 * selected before the first click, so a Shift double click can add to it; a
 * quick third click counts as a double again (so it re-applies, not undoes, the
 * type selection).
 */
export class DoubleClick {
  private last: { entity: Entity; atMs: number; before: readonly Entity[] } | null = null;

  /** Records a select click (entity null: empty ground); returns the selection before the first click on a double, else null. */
  click(entity: Entity | null, atMs: number, before: readonly Entity[]): readonly Entity[] | null {
    const last = this.last;
    if (entity && last && last.entity === entity && atMs - last.atMs <= SELECTION.doubleClickMs) {
      this.last = { ...last, atMs };
      return last.before;
    }
    this.last = entity ? { entity, atMs, before } : null;
    return null;
  }

  /** Forgets the pending click (a drag, a command). */
  reset(): void {
    this.last = null;
  }
}

import type { Entity } from '../ecs/components';
import { insideFootprint } from '../ecs/footprint';
import { isWorkableBy } from '../ecs/systems/gathering/gatherQueries';
import { canWorkNode } from '../ecs/workers';
import type { EcsWorld } from '../ecs/world';
import type { TileCoord } from '../iso/coordinates';

/**
 * Rally points (M25): the human's own trainers send what they train to a
 * tile. The AI never sets one, so its matches are unchanged.
 */

/** Whether `e` is `playerId`'s finished, living building with a training queue. */
export function canRally(e: Entity, playerId: number): boolean {
  return !!e.building && !!e.trainingQueue && e.owner?.playerId === playerId && !e.underConstruction && !e.dying;
}

/** The selected entities that take a rally point from `playerId`'s command. */
export function rallyTrainers(selected: readonly Entity[], playerId: number): Entity[] {
  return selected.filter((e) => canRally(e, playerId));
}

/**
 * A command on `tile` with trainers selected: each own finished trainer
 * gets its rally point there, or loses it when the tile is on its own
 * footprint. Returns what happened ('set' wins over 'cleared' for a mixed
 * selection), or null when no selected entity takes a rally point.
 */
export function setRallyPoints(world: EcsWorld, selected: readonly Entity[], tile: TileCoord, playerId: number): 'set' | 'cleared' | null {
  let result: 'set' | 'cleared' | null = null;
  for (const b of rallyTrainers(selected, playerId)) {
    if (insideFootprint(tile, b.position!, b.building!.footprint)) {
      if (b.rallyPoint) world.removeComponent(b, 'rallyPoint');
      result ??= 'cleared';
      continue;
    }
    if (b.rallyPoint) b.rallyPoint = { tx: tile.tx, ty: tile.ty };
    else world.addComponent(b, 'rallyPoint', { tx: tile.tx, ty: tile.ty });
    result = 'set';
  }
  return result;
}

/** A finished resource node on the tile that `unit` may work (ownerless / Gaia or its own). */
function workableNodeAt(world: EcsWorld, tile: TileCoord, unit: Entity): Entity | null {
  const playerId = unit.owner?.playerId;
  for (const n of world.with('position', 'resourceNode')) {
    if (n.underConstruction || n.dying || !isWorkableBy(n, playerId) || !canWorkNode(unit, n)) continue;
    const on = n.building ? insideFootprint(tile, n.position, n.building.footprint) : n.position.tx === tile.tx && n.position.ty === tile.ty;
    if (on) return n;
  }
  return null;
}

/**
 * A freshly trained unit's order toward its trainer's rally point: it
 * gathers the node there if it can work it (a villager wood, gold, berries
 * or a farm; a fishing boat fish), else it walks there (an unreachable
 * tile: as near as the pathfinder gets). Traders only walk, no route.
 */
export function sendToRally(world: EcsWorld, unit: Entity, point: TileCoord): void {
  const node = workableNodeAt(world, point, unit);
  if (node?.id !== undefined) {
    world.addComponent(unit, 'gatherIntent', { nodeId: node.id });
    return;
  }
  world.addComponent(unit, 'moveIntent', { target: { tx: point.tx, ty: point.ty } });
}

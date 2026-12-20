import type { TileCoord } from '../iso/coordinates';
import type { Entity } from './components';
import type { EcsWorld } from './world';

/** Where a unit is walking: its pending order's tile, else the end of its path. */
export function headingOf(entity: Entity): TileCoord | undefined {
  return entity.moveIntent?.target ?? entity.movable?.path.at(-1);
}

/**
 * Drops whatever a unit was doing (gather target, gather / attack / move
 * intents, build command, a repair (M18), a monk's conversion, boarding and unloading, a trade route, M26's attack-move, waypoints and self-picked fight, M27's patrol, M28's build queue, M36's walk to shelter; never the stance) so a new order is obeyed. Used by the human's
 * right-click orders and by the AI alike.
 */
export function clearUnitOrders(world: EcsWorld, entity: Entity): void {
  if (entity.gatherer) {
    entity.gatherer.targetNodeId = undefined;
    entity.gatherer.dropoffId = undefined;
  }
  if (entity.gatherIntent) world.removeComponent(entity, 'gatherIntent');
  if (entity.attackIntent) world.removeComponent(entity, 'attackIntent');
  if (entity.buildCommand) world.removeComponent(entity, 'buildCommand');
  if (entity.repairIntent) world.removeComponent(entity, 'repairIntent');
  if (entity.moveIntent) world.removeComponent(entity, 'moveIntent');
  if (entity.convertIntent) world.removeComponent(entity, 'convertIntent');
  if (entity.boardIntent) world.removeComponent(entity, 'boardIntent');
  if (entity.unloadIntent) world.removeComponent(entity, 'unloadIntent');
  if (entity.tradeRoute) world.removeComponent(entity, 'tradeRoute');
  if (entity.attackMove) world.removeComponent(entity, 'attackMove');
  if (entity.waypoints) world.removeComponent(entity, 'waypoints');
  if (entity.engage) world.removeComponent(entity, 'engage');
  if (entity.patrol) world.removeComponent(entity, 'patrol');
  if (entity.buildQueue) world.removeComponent(entity, 'buildQueue');
  if (entity.shelter) world.removeComponent(entity, 'shelter');
}

import { AUTO_ENGAGE } from '../config/constants';
import type { Entity } from '../ecs/components';
import { canAttackTarget } from '../ecs/navLayer';
import { targetDistance } from '../ecs/systems/CombatSystem';
import type { EcsWorld } from '../ecs/world';
import type { TileCoord } from '../iso/coordinates';
import { isFriendly, NO_TEAMS, type TeamLookup } from './diplomacy';
import { NO_TREATY, truceBetween, type TreatyGate } from './treaty';

/** Who a self-picked fight is seen and judged by (M26): the commanding player's fog, teams and treaty. */
export interface EngageRules {
  /** Whether the player sees `target` (a fogged enemy is no target). Default: everything. */
  readonly canSee?: (target: Entity) => boolean;
  readonly teams?: TeamLookup;
  readonly treaty?: TreatyGate;
}

/**
 * Whether `e` fights for itself (M26): a living unit with an attack that is
 * no villager (villagers are sent to fight by hand). Kings, monks, traders
 * and transports have no attack, so they never qualify.
 */
export function isFighter(e: Entity): boolean {
  return !!e.unit && !!e.attacker && !!e.position && !e.dying && e.unit.unitType !== 'villager';
}

/** Whether a unit has no order of any kind and stands still (M26: self-defence only wakes an idle unit). */
export function isIdle(e: Entity): boolean {
  if (e.movable && e.movable.path.length > 0) return false;
  return !e.moveIntent && !e.waypoints && onlyMoves(e);
}

/**
 * Whether a unit has no order but (at most) a move (M26): no attack, work,
 * route or attack-move. A Shift-command appends a waypoint to such a unit's
 * walk; anything else busy starts afresh.
 */
export function onlyMoves(e: Entity): boolean {
  return (
    e.gatherer?.targetNodeId === undefined &&
    !e.attackIntent &&
    !e.gatherIntent &&
    !e.buildCommand &&
    !e.repairIntent &&
    !e.boardIntent &&
    !e.unloadIntent &&
    !e.convertIntent &&
    !e.tradeRoute &&
    !e.attackMove
  );
}

/** How far a fighter looks for a fight (M26): its range, at least AUTO_ENGAGE.radius. */
export function engageReach(e: Entity): number {
  return Math.max(e.attacker?.range ?? 0, AUTO_ENGAGE.radius);
}

/**
 * The nearest enemy `fighter` may pick a fight with (M26), within
 * engageReach: a living unit of another, non-allied player (Gaia too) the
 * player sees and the fighter can hurt, not under the treaty; with
 * `buildings`, when no unit qualifies, the nearest such building that is
 * not a wall (a wall would stall an attack-move). Ties go to the lower id.
 */
export function findEngageTarget(world: EcsWorld, fighter: Entity, rules: EngageRules = {}, buildings = false): Entity | null {
  const me = fighter.owner?.playerId;
  const from = fighter.position;
  if (me === undefined || !from) return null;
  const canSee = rules.canSee ?? (() => true);
  const teams = rules.teams ?? NO_TEAMS;
  const treaty = rules.treaty ?? NO_TREATY;
  const reach = engageReach(fighter);
  // [0]: the nearest unit, [1]: the nearest building.
  const best: Array<{ e: Entity; d: number } | undefined> = [undefined, undefined];
  for (const c of world.with('position', 'owner', 'health')) {
    if (c === fighter || c.dying || c.id === undefined) continue;
    const isBuilding = !!c.building;
    if (!isBuilding && !c.unit) continue;
    if (isBuilding && (!buildings || c.building!.type === 'wall')) continue;
    if (isFriendly(teams, c.owner.playerId, me) || truceBetween(treaty, teams, c.owner.playerId, me)) continue;
    const d = targetDistance(from, c);
    if (d > reach || !canAttackTarget(fighter, c) || !canSee(c)) continue;
    const slot = isBuilding ? 1 : 0;
    const held = best[slot];
    if (held && (held.d < d || (held.d === d && (held.e.id ?? 0) < c.id))) continue;
    best[slot] = { e: c, d };
  }
  return best[0]?.e ?? best[1]?.e ?? null;
}

/** Chebyshev tiles between two tiles. */
export function tileDistance(a: TileCoord, b: TileCoord): number {
  return Math.max(Math.abs(a.tx - b.tx), Math.abs(a.ty - b.ty));
}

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

/**
 * Whether `e` is a villager that defends itself (M35): a living villager
 * with an attack and empty hands (a loaded one is still on its way to a
 * drop-off: the gathering system would pull it off the fight). Only an idle
 * one answers, and only an enemy unit close by.
 */
export function isDefendingVillager(e: Entity): boolean {
  return (
    !!e.unit && !!e.attacker && !!e.position && !e.dying && e.unit.unitType === 'villager' && (e.gatherer?.carrying ?? 0) === 0
  );
}

/** How far a self-picked fight may drag `e` (M35): a villager AUTO_ENGAGE.villagerLeash, a fighter by stance. */
export function selfDefenceLeash(e: Entity): number {
  return isDefendingVillager(e) ? AUTO_ENGAGE.villagerLeash : engageLeash(stanceOf(e));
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
    !e.shelter &&
    !e.convertIntent &&
    !e.tradeRoute &&
    !e.attackMove &&
    !e.patrol
  );
}

/** A fighter's stance (M27): how far it looks for a fight of its own and how far it chases. */
export type Stance = 'aggressive' | 'defensive' | 'standGround';

export const STANCES: readonly Stance[] = ['aggressive', 'defensive', 'standGround'];

/** `e`'s stance: the saved component, aggressive without one. */
export function stanceOf(e: Entity): Stance {
  return e.stance ?? 'aggressive';
}

/**
 * How far a fighter looks for a fight (M26): its range, at least
 * AUTO_ENGAGE.radius; by stance (M27, self-defence only): defensive at least
 * AUTO_ENGAGE.defensiveRadius, stand-ground exactly its range.
 */
export function engageReach(e: Entity, stance: Stance = 'aggressive'): number {
  const range = e.attacker?.range ?? 0;
  if (stance === 'standGround') return range;
  return Math.max(range, stance === 'defensive' ? AUTO_ENGAGE.defensiveRadius : AUTO_ENGAGE.radius);
}

/** How far a self-picked fight may drag a fighter from where it began (M27): by stance; stand-ground never moves. */
export function engageLeash(stance: Stance): number {
  return stance === 'standGround' ? 0 : stance === 'defensive' ? AUTO_ENGAGE.defensiveLeash : AUTO_ENGAGE.leash;
}

/**
 * The nearest enemy `fighter` may pick a fight with (M26), within
 * engageReach: a living unit of another, non-allied player (Gaia too) the
 * player sees and the fighter can hurt, not under the treaty; with
 * `buildings`, when no unit qualifies, the nearest such building that is
 * not a wall (a wall would stall an attack-move). Ties go to the lower id.
 * `reach` overrides the search radius (M27: a stance's engageReach).
 */
export function findEngageTarget(
  world: EcsWorld,
  fighter: Entity,
  rules: EngageRules = {},
  buildings = false,
  reach: number = engageReach(fighter),
): Entity | null {
  const me = fighter.owner?.playerId;
  const from = fighter.position;
  if (me === undefined || !from) return null;
  const canSee = rules.canSee ?? (() => true);
  const teams = rules.teams ?? NO_TEAMS;
  const treaty = rules.treaty ?? NO_TREATY;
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

/** `playerId`'s living own fighters among `selected`. */
function ownFighters(selected: readonly Entity[], playerId: number): Entity[] {
  return selected.filter((e) => e.owner?.playerId === playerId && isFighter(e));
}

/**
 * Sets the stance (M27) of `playerId`'s selected own fighters; aggressive
 * removes the component. Returns how many were set.
 */
export function setStance(world: EcsWorld, selected: readonly Entity[], playerId: number, stance: Stance): number {
  const fighters = ownFighters(selected, playerId);
  for (const e of fighters) {
    if (stance === 'aggressive') {
      if (e.stance) world.removeComponent(e, 'stance');
    } else if (e.stance) e.stance = stance;
    else world.addComponent(e, 'stance', stance);
  }
  return fighters.length;
}

/** The stance a selection shows (M27): its first own fighter's, null without one. */
export function selectionStance(selected: readonly Entity[], playerId: number): Stance | null {
  const first = ownFighters(selected, playerId)[0];
  return first ? stanceOf(first) : null;
}

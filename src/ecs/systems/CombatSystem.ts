import type { With } from 'miniplex';
import type { TileCoord } from '../../iso/coordinates';
import type { MapData } from '../../map/MapData';
import { UNLIMITED_PATHS, type PathAllowance } from '../../map/pathBudget';
import { findPathToNearest } from '../../map/pathfinding';
import { BREACH_SEARCH_RADIUS, NAVAL, REPATH_RETRY_MS, TOWER_PROJECTILE, UNIT_PROJECTILE } from '../../config/balance';
import { findBreachTarget } from '../../game/breach';
import { isFriendly, NO_TEAMS, type TeamLookup } from '../../game/diplomacy';
import { NO_TREATY, truceBetween, type TreatyGate } from '../../game/treaty';
import { computeDamage } from '../../game/damage';
import { applyDamage, type GameNow } from '../../game/kill';
import { isShootingBuilding, shotOrigin } from '../../game/landmarks';
import { boostArmor, boostAttack, bonusesFor } from '../../game/modifiers';
import type { PlayerManager } from '../../game/PlayerManager';
import type { ProjectileKind } from '../../types';
import { fireProjectile } from '../archetypes/projectile';
import type { Entity } from '../components';
import { escapeRulesAt } from '../escapeRules';
import { faceToward } from './facing';
import { towerLaunchHeight } from './combatFx/fxMath';
import type { EcsWorld } from '../world';
import { canAttackTarget, moveLayerOf, navGridFor } from '../navLayer';
import type { NavGrid } from '../../map/navGrid';
import { STRICT_ESCAPE } from '../../map/escape';
import { seaAt } from '../../map/waterBodies';

type Attacker = With<Entity, 'position' | 'attacker' | 'attackIntent' | 'owner'>;
type Target = With<Entity, 'position' | 'health' | 'owner'>;

const NO_ARMOR = { melee: 0, pierce: 0 } as const;

/**
 * Resolves attackIntent each tick:
 *   - Target missing / own or allied (M16) / dying / under the treaty (M16) → drop intent.
 *   - Out of range → walk toward it (updates movable.path).
 *   - In range → if cooldown ready, deal damage (melee) or fire a
 *     projectile (ranged); if not, idle.
 *
 * When target HP hits 0 we attach a `dying` tag (DeathSystem handles
 * the rest) and strip components that would let the corpse act.
 *
 * Walls: a unit that cannot get within reach of its target (enclosed by
 * enemy walls / buildings) attacks the nearest hostile building in the
 * way and goes back to the real target once it has fallen.
 */
export class CombatSystem {
  private readonly world: EcsWorld;
  private readonly mapData: MapData;
  /** Clock and per-unit earliest next repath, so walled-off targets are not re-planned every tick. */
  private nowMs = 0;
  private readonly repathAt = new WeakMap<object, number>();
  /**
   * Per ship (M14): the attack order (and target) out of reach from its water, since when (system clock),
   * and when it looks again. A new order, a new target or a reachable / in-range target starts afresh.
   */
  private readonly outOfReach = new WeakMap<object, { readonly order: object; readonly targetId: number; readonly sinceMs: number; retryAt: number }>();

  constructor(
    world: EcsWorld,
    mapData: MapData,
    private readonly players: PlayerManager | null = null,
    private readonly paths: PathAllowance = UNLIMITED_PATHS,
    /** The treaty (M16): while it holds, an attack on another team's player is dropped (asked every tick). */
    private readonly treaty: TreatyGate = NO_TREATY,
    /** The match's game time (M18): a hit building records it (no repair under fire). None: no record. */
    private readonly gameNow?: GameNow,
  ) {
    this.world = world;
    this.mapData = mapData;
  }

  /** Teams (M16): the player manager, or none (everyone hostile) without one. */
  private get teams(): TeamLookup {
    return this.players ?? NO_TEAMS;
  }

  update(deltaMs: number): void {
    this.nowMs += deltaMs;
    for (const a of this.world.with('position', 'attacker', 'owner')) {
      if (a.attacker.cooldownRemaining > 0) {
        a.attacker.cooldownRemaining = Math.max(
          0,
          a.attacker.cooldownRemaining - deltaMs,
        );
      }
    }

    const attackers = this.world.with(
      'position',
      'attacker',
      'attackIntent',
      'owner',
    );
    // Snapshot: a kill also strips the victim's attackIntent, which would shift the live query mid-loop.
    for (const a of [...attackers]) {
      if (a.attackIntent) this.tick(a, deltaMs);
    }
  }

  private tick(a: Attacker, _deltaMs: number): void {
    if ((a as Entity).dying) {
      this.world.removeComponent(a as Entity, 'attackIntent');
      return;
    }
    const target = this.findEntityById(a.attackIntent.targetId) as
      | Target
      | undefined;
    if (!target || !target.owner || !target.health || (target as Entity).dying) {
      this.endTarget(a);
      return;
    }
    // An own or allied unit (M16; Gaia stays a target), or one this attacker cannot reach (a ship, for a melee unit, M14): no fight.
    // The treaty (M16): no fight between teams while it holds; the intent goes, nothing sticks (Gaia stays a target).
    if (
      isFriendly(this.teams, target.owner.playerId, a.owner.playerId) ||
      truceBetween(this.treaty, this.teams, target.owner.playerId, a.owner.playerId) ||
      !canAttackTarget(a as Entity, target as Entity)
    ) {
      this.world.removeComponent(a as Entity, 'attackIntent');
      return;
    }
    // A fort landmark measures from its footprint centre (shotOrigin); units and towers from their tile.
    const origin = shotOrigin(a);
    const dist = targetDistance(origin, target);
    // A unit on blocked ground (a foundation laid over it) steps out before it fights.
    const stranded = !!a.movable && !navGridFor(this.mapData, a as Entity).isPassable(a.position.tx, a.position.ty);
    if (dist > a.attacker.range || stranded) {
      this.walkIntoRange(a, target);
      return;
    }
    // In range: no longer out of reach (a ship's wait starts afresh next time).
    this.outOfReach.delete(a);
    // In range — halt any residual motion and swing if ready.
    if (a.movable) {
      a.movable.path = [];
      a.movable.progress = 0;
    }
    faceToward(a as Entity, target as Entity);
    if (a.attacker.cooldownRemaining > 0) return;

    a.attacker.cooldownRemaining = a.attacker.cooldownMs;

    // Technology bonuses are applied when the hit / payload is built.
    const attack = boostAttack(a.attacker, bonusesFor(this.players, a));
    const kind = projectileKindFor(a);
    if (kind) {
      // Ranged: damage lands when the projectile arrives (ProjectileSystem).
      fireProjectile(this.world, {
        kind,
        from: { x: origin.tx, y: origin.ty },
        target: target as Entity,
        ownerId: a.owner.playerId,
        payload: attack,
        ...(isShootingBuilding(a as Entity)
          ? { launchHeight: towerLaunchHeight(this.players?.get(a.owner.playerId)?.age ?? 1) }
          : {}),
      });
      return;
    }

    const killed = applyDamage(
      this.world,
      target,
      computeDamage(
        attack,
        boostArmor((target as Entity).armor ?? NO_ARMOR, bonusesFor(this.players, target as Entity)),
        (target as Entity).unit?.unitType,
      ),
      a.owner.playerId,
      this.gameNow?.(),
    );
    if (killed) this.endTarget(a);
  }

  /** The current target is gone: resume the breached-for target, or stop attacking. */
  private endTarget(a: Attacker): void {
    const resume = a.attackIntent.resumeTargetId;
    if (resume === undefined) {
      this.world.removeComponent(a as Entity, 'attackIntent');
      return;
    }
    a.attackIntent.targetId = resume;
    delete a.attackIntent.resumeTargetId;
    this.repathAt.delete(a);
  }

  /**
   * Stuck short of `target`: switch to the hostile building blocking the
   * way. Returns false when nothing hostile is in the way, or while a
   * blocking building is still collapsing (the caller retries later).
   */
  private tryBreach(a: Attacker, target: Target): boolean {
    const decision = findBreachTarget(
      this.world.with('building', 'position', 'owner', 'health'),
      a.position,
      target,
      a.owner.playerId,
      Math.max(BREACH_SEARCH_RADIUS, Math.floor(a.attacker.range)),
      this.teams,
    );
    if (decision?.kind !== 'attack' || decision.target.id === undefined) return false;
    a.attackIntent.resumeTargetId ??= a.attackIntent.targetId;
    a.attackIntent.targetId = decision.target.id;
    return true;
  }

  private walkIntoRange(a: Attacker, target: Target): void {
    if (!a.movable) return;
    // Already moving toward something? Keep going; we'll re-check next tick.
    if (a.movable.path.length > 0) return;
    // A ship (M14) closes in on the water layer and never breaches anything.
    if (moveLayerOf(a as Entity) === 'water') {
      this.sailIntoRange(a, target);
      return;
    }
    if ((this.repathAt.get(a) ?? 0) > this.nowMs) return;
    if (!this.paths.take()) return;
    // Every tile in reach blocked (e.g. ringed by walls): head for the target itself;
    // findPathToNearest stops at the closest reachable tile.
    const grid = navGridFor(this.mapData, a as Entity);
    const goal = findAdjacentToTarget(grid, target, a.position, a.attacker.range);
    const escape = escapeRulesAt(this.world, a.position, this.mapData, a.owner?.playerId ?? 0);
    const path = findPathToNearest(grid, a.position, goal ?? target.position, escape);
    if (!path || path.length < 2) {
      // Walled off and already as close as possible: breach, or retry later (not every tick).
      if (this.tryBreach(a, target)) return;
      this.repathAt.set(a, this.nowMs + REPATH_RETRY_MS);
      return;
    }
    a.movable.path = path.slice(1);
    a.movable.progress = 0;
  }

  /**
   * A ship shoots only from water it can sail to. None in range of the target (far inland, or only
   * a lake beyond the land): it looks again every REPATH_RETRY_MS (no path search spent) and gives
   * the attack up once out of reach for NAVAL.shipUnreachableGiveUpMs (never retried forever,
   * never dropped for a target only briefly inland).
   */
  private sailIntoRange(a: Attacker, target: Target): void {
    const order = a.attackIntent;
    let wait = this.outOfReach.get(a);
    if (wait && (wait.order !== order || wait.targetId !== order.targetId)) wait = undefined;
    if (wait && wait.retryAt > this.nowMs) return;
    const sea = ownWater(this.mapData, a.position);
    if (!anyTileInReach(sea, target, a.attacker.range)) {
      if (!wait) {
        this.outOfReach.set(a, { order, targetId: order.targetId, sinceMs: this.nowMs, retryAt: this.nowMs + REPATH_RETRY_MS });
      } else if (this.nowMs - wait.sinceMs >= NAVAL.shipUnreachableGiveUpMs) {
        this.outOfReach.delete(a);
        this.endTarget(a);
      } else {
        wait.retryAt = this.nowMs + REPATH_RETRY_MS;
      }
      return;
    }
    this.outOfReach.delete(a);
    if ((this.repathAt.get(a) ?? 0) > this.nowMs) return;
    if (!this.paths.take()) return;
    // Reachable: the candidate list and its sort only once a path search will run.
    const goal = findAdjacentToTarget(sea, target, a.position, a.attacker.range)!;
    const path = findPathToNearest(navGridFor(this.mapData, a as Entity), a.position, goal, STRICT_ESCAPE);
    if (!path || path.length < 2) {
      this.repathAt.set(a, this.nowMs + REPATH_RETRY_MS);
      return;
    }
    a.movable!.path = path.slice(1);
    a.movable!.progress = 0;
  }

  private findEntityById(id: number): Entity | undefined {
    for (const entity of this.world.entities) {
      if (entity.id === id) return entity;
    }
    return undefined;
  }
}

/** Projectile kind for a ranged attacker (unit, tower or fort landmark); undefined = melee. */
function projectileKindFor(a: Attacker): ProjectileKind | undefined {
  const e = a as Entity;
  if (e.unit) return UNIT_PROJECTILE[e.unit.unitType];
  if (isShootingBuilding(e)) return TOWER_PROJECTILE;
  return undefined;
}

/** Chebyshev tiles from `v` to a unit, or to the nearest tile of a building's footprint. */
export function targetDistance(v: TileCoord, target: Target): number {
  const b = (target as Entity).building;
  if (!b) {
    return Math.max(Math.abs(v.tx - target.position.tx), Math.abs(v.ty - target.position.ty));
  }
  const cx = target.position.tx + (b.footprint.width - 1) / 2;
  const cy = target.position.ty + (b.footprint.height - 1) / 2;
  return Math.max(Math.abs(v.tx - cx) - (b.footprint.width - 1) / 2, Math.abs(v.ty - cy) - (b.footprint.height - 1) / 2);
}

/** The part of the water layer a ship at `from` can sail to (its own sea, M14): a label lookup, no flood. */
function ownWater(map: MapData, from: TileCoord): NavGrid {
  const sea = seaAt(map, from);
  return { width: map.width, height: map.height, isPassable: (tx, ty) => sea.has(tx, ty) };
}

/**
 * Visits each tile within `range` of `target` (around a building's footprint, or around a unit)
 * in a fixed order; stops and returns true as soon as `visit` returns true.
 */
function someTileInReach(target: Target, range: number, visit: (tx: number, ty: number) => boolean): boolean {
  const b = (target as Entity).building;
  const span = Math.max(1, Math.floor(range));
  const { tx: ox, ty: oy } = target.position;
  if (b) {
    // A ring of tiles around the footprint at `span` distance.
    for (let dy = -span; dy <= b.footprint.height - 1 + span; dy++) {
      for (let dx = -span; dx <= b.footprint.width - 1 + span; dx++) {
        const inside = dx >= 0 && dx < b.footprint.width && dy >= 0 && dy < b.footprint.height;
        if (!inside && visit(ox + dx, oy + dy)) return true;
      }
    }
    return false;
  }
  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      if ((dx !== 0 || dy !== 0) && visit(ox + dx, oy + dy)) return true;
    }
  }
  return false;
}

/** Whether some passable tile of `map` lies within `range` of `target` (no allocation). */
function anyTileInReach(map: NavGrid, target: Target, range: number): boolean {
  return someTileInReach(target, range, (tx, ty) => map.isPassable(tx, ty));
}

function findAdjacentToTarget(
  map: NavGrid,
  target: Target,
  from: TileCoord,
  range: number,
): TileCoord | null {
  const passable: TileCoord[] = [];
  someTileInReach(target, range, (tx, ty) => {
    if (map.isPassable(tx, ty)) passable.push({ tx, ty });
    return false;
  });
  if (passable.length === 0) return null;
  passable.sort(
    (a, b2) =>
      Math.abs(a.tx - from.tx) + Math.abs(a.ty - from.ty) -
      (Math.abs(b2.tx - from.tx) + Math.abs(b2.ty - from.ty)),
  );
  return passable[0]!;
}

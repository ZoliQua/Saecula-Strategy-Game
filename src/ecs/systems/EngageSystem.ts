import { AUTO_ENGAGE } from '../../config/constants';
import {
  engageLeash,
  engageReach,
  findEngageTarget,
  isDefendingVillager,
  isFighter,
  isIdle,
  selfDefenceLeash,
  stanceOf,
  tileDistance,
  type EngageRules,
} from '../../game/engage';
import type { Entity } from '../components';
import { targetDistance } from './CombatSystem';
import type { EcsWorld } from '../world';

/** Whose units this system drives (M26: the human in a live match), and how that player sees and judges a fight. */
export interface EngageOptions extends EngageRules {
  readonly playerId: number;
}

/**
 * The human's standing orders (M26), ticked before path finding:
 *  1. Waypoints: a unit whose move ended walks to its next queued tile.
 *  2. The leash: a self-picked fight (`engage`) that dragged the unit more
 *     than AUTO_ENGAGE.leash tiles from where it began is dropped; a unit
 *     with no attack-move walks back there. A fight that ended drops `engage`.
 *  3. Attack-move: the unit fights the nearest enemy unit (else non-wall
 *     building) in reach, otherwise walks on; it is done on the target tile,
 *     or when a fresh move from its tile brought it no further.
 *  4. Self-defence: an idle fighter attacks the nearest enemy unit in reach;
 *     an idle villager (M35) one within AUTO_ENGAGE.villagerRadius.
 * Self-defence follows the unit's stance (M27: reach and leash; a
 * stand-ground unit drops a target that left its range). A patrol (M27) is
 * an attack-move that turns back at each end; a leg that never left its
 * start tile ends it.
 * Looks for a fight at most every AUTO_ENGAGE.scanMs per unit (staggered by
 * id). Only `playerId`'s units: the AIs and headless matches never run it.
 */
export class EngageSystem {
  private nowMs = 0;
  /** Per unit: when it may look for a fight again. */
  private readonly nextScanAt = new WeakMap<Entity, number>();
  /** Per attack-moving unit: the tile it was last sent on from (no progress from there again means it arrived). */
  private readonly sentFrom = new WeakMap<Entity, string>();
  /** Per engaged unit: its tile and since when it has stood there out of range (a stalled fight). */
  private readonly standing = new WeakMap<Entity, { key: string; sinceMs: number }>();
  /** Units walking back after a dropped fight: their cooldown starts when they stop. */
  private readonly returning = new WeakSet<Entity>();
  /** Per patrolling unit: its patrol and the tile its current leg began on. */
  private readonly legStart = new WeakMap<Entity, { patrol: object; key: string }>();

  constructor(
    private readonly world: EcsWorld,
    private readonly options: EngageOptions,
  ) {}

  update(deltaMs: number): void {
    this.nowMs += deltaMs;
    for (const e of [...this.world.with('unit', 'owner', 'position')]) {
      if (e.owner.playerId !== this.options.playerId || e.dying) continue;
      this.walkWaypoints(e);
      this.endReturn(e);
      this.holdLeash(e);
      // A patrol with no leg under way (only a crafted save holds one) starts its leg toward b.
      if (e.patrol && !e.attackMove && !e.attackIntent) this.world.addComponent(e, 'attackMove', { target: { tx: e.patrol.b.tx, ty: e.patrol.b.ty } });
      if (e.attackMove) this.attackMove(e);
      else if (isFighter(e) && isIdle(e) && this.mayScan(e)) {
        const foe = findEngageTarget(this.world, e, this.options, false, engageReach(e, stanceOf(e)));
        if (foe) this.engage(e, foe);
      } else if (isDefendingVillager(e) && isIdle(e) && this.mayScan(e)) {
        const foe = findEngageTarget(this.world, e, this.options, false, AUTO_ENGAGE.villagerRadius);
        if (foe) this.engage(e, foe);
      }
    }
  }

  /** Not moving (no path, no pending move). */
  private stopped(e: Entity): boolean {
    return !e.moveIntent && (!e.movable || e.movable.path.length === 0);
  }

  private walkWaypoints(e: Entity): void {
    const queue = e.waypoints;
    if (!queue || !this.stopped(e) || e.attackIntent) return;
    const next = queue.shift();
    if (queue.length === 0) this.world.removeComponent(e, 'waypoints');
    if (next) this.world.addComponent(e, 'moveIntent', { target: { tx: next.tx, ty: next.ty } });
  }

  /** A unit back from a dropped fight (stopped, or given other work) waits AUTO_ENGAGE.leashCooldownMs before looking again. */
  private endReturn(e: Entity): void {
    if (!this.returning.has(e) || !this.stopped(e)) return;
    this.returning.delete(e);
    this.nextScanAt.set(e, this.nowMs + AUTO_ENGAGE.leashCooldownMs);
  }

  /**
   * Drops a self-picked fight that dragged the unit beyond the leash, that
   * turned into a breach (the combat system switched to a building in the
   * way: self-defence never starts a siege), or that stalled (no step and
   * not in range for AUTO_ENGAGE.stallMs: a target it cannot reach). The
   * leash follows the stance (M27) except on an attack-move; a stand-ground
   * fight also ends when the target is out of range.
   */
  private holdLeash(e: Entity): void {
    const fight = e.engage;
    if (!fight) return;
    const intent = e.attackIntent;
    if (!intent) {
      this.world.removeComponent(e, 'engage');
      this.standing.delete(e);
      return;
    }
    const stance = e.attackMove ? 'aggressive' : stanceOf(e);
    const leash = e.attackMove ? engageLeash(stance) : selfDefenceLeash(e);
    const leashed = tileDistance(e.position!, fight.anchor) > leash;
    const outOfRange = stance === 'standGround' && !this.inRange(e, intent.targetId);
    if (!leashed && !outOfRange && intent.resumeTargetId === undefined && !this.stalled(e, intent.targetId)) return;
    this.world.removeComponent(e, 'attackIntent');
    this.world.removeComponent(e, 'engage');
    this.standing.delete(e);
    this.halt(e);
    // A stand-ground unit whose target stepped away may answer the next one at once.
    if (!outOfRange || leashed) this.nextScanAt.set(e, this.nowMs + AUTO_ENGAGE.leashCooldownMs);
    // Self-defence goes back to its post (the cooldown restarts there); an attack-move just marches on.
    if (!e.attackMove && (e.position!.tx !== fight.anchor.tx || e.position!.ty !== fight.anchor.ty)) {
      this.world.addComponent(e, 'moveIntent', { target: { tx: fight.anchor.tx, ty: fight.anchor.ty } });
      this.returning.add(e);
    }
  }

  /** True once the unit has stood on one tile, out of range of `targetId`, for AUTO_ENGAGE.stallMs. */
  private stalled(e: Entity, targetId: number): boolean {
    const key = `${e.position!.tx},${e.position!.ty}`;
    const seen = this.standing.get(e);
    if (!seen || seen.key !== key) {
      this.standing.set(e, { key, sinceMs: this.nowMs });
      return false;
    }
    if (this.inRange(e, targetId)) {
      seen.sinceMs = this.nowMs;
      return false;
    }
    return this.nowMs - seen.sinceMs >= AUTO_ENGAGE.stallMs;
  }

  /** Whether `targetId` is a living target within `e`'s range. */
  private inRange(e: Entity, targetId: number): boolean {
    const target = this.world.entities.find((c) => c.id === targetId);
    return !!(
      target?.position &&
      target.health &&
      target.owner &&
      targetDistance(e.position!, target as Parameters<typeof targetDistance>[1]) <= (e.attacker?.range ?? 0)
    );
  }

  private attackMove(e: Entity): void {
    if (e.attackIntent) return;
    const patrol = e.patrol;
    // A patrol first seen (just ordered, or loaded from a save) has no known
    // leg start: its first leg never ends it (a save may fall on the very
    // tile a leg turns on); an unreachable end then ends it on the next leg.
    if (patrol && this.legStart.get(e)?.patrol !== patrol) this.legStart.set(e, { patrol, key: '' });
    if (isFighter(e) && this.mayScan(e)) {
      const foe = findEngageTarget(this.world, e, this.options, true);
      if (foe) {
        this.engage(e, foe);
        return;
      }
    }
    if (!this.stopped(e)) return;
    const target = e.attackMove!.target;
    const here = `${e.position!.tx},${e.position!.ty}`;
    if ((e.position!.tx === target.tx && e.position!.ty === target.ty) || this.sentFrom.get(e) === here) {
      this.world.removeComponent(e, 'attackMove');
      this.sentFrom.delete(e);
      if (patrol) this.turnPatrol(e, patrol, target, here);
      return;
    }
    this.sentFrom.set(e, here);
    this.world.addComponent(e, 'moveIntent', { target: { tx: target.tx, ty: target.ty } });
  }

  /**
   * A patrol leg toward `reached` ended on `here` (M27): the next leg heads
   * for the other end, unless this leg never left its start tile (an end it
   * cannot reach), which ends the patrol.
   */
  private turnPatrol(e: Entity, patrol: NonNullable<Entity['patrol']>, reached: { tx: number; ty: number }, here: string): void {
    if (this.legStart.get(e)?.key === here) {
      this.world.removeComponent(e, 'patrol');
      this.legStart.delete(e);
      return;
    }
    const atA = reached.tx === patrol.a.tx && reached.ty === patrol.a.ty;
    const next = atA ? patrol.b : patrol.a;
    this.legStart.set(e, { patrol, key: here });
    this.world.addComponent(e, 'attackMove', { target: { tx: next.tx, ty: next.ty } });
  }

  /** Throttle: true at most once per AUTO_ENGAGE.scanMs per unit; a unit seen first scans at a staggered time. */
  private mayScan(e: Entity): boolean {
    const at = this.nextScanAt.get(e);
    if (at === undefined) {
      const stagger = ((e.id ?? 0) % 8) * (AUTO_ENGAGE.scanMs / 8);
      this.nextScanAt.set(e, this.nowMs + stagger);
      return stagger === 0;
    }
    if (at > this.nowMs) return false;
    this.nextScanAt.set(e, this.nowMs + AUTO_ENGAGE.scanMs);
    return true;
  }

  private engage(e: Entity, foe: Entity): void {
    this.halt(e);
    // A fight from the tile it was last sent on from must not read as "arrived" afterwards.
    this.sentFrom.delete(e);
    this.standing.delete(e);
    this.world.addComponent(e, 'attackIntent', { targetId: foe.id! });
    this.world.addComponent(e, 'engage', { anchor: { tx: e.position!.tx, ty: e.position!.ty } });
  }

  /** Drops the current walk, so the combat system plans its own toward the target. */
  private halt(e: Entity): void {
    if (e.moveIntent) this.world.removeComponent(e, 'moveIntent');
    if (e.movable) {
      e.movable.path = [];
      e.movable.progress = 0;
    }
  }
}

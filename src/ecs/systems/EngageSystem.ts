import { AUTO_ENGAGE } from '../../config/constants';
import { findEngageTarget, isFighter, isIdle, tileDistance, type EngageRules } from '../../game/engage';
import type { Entity } from '../components';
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
 *  4. Self-defence: an idle fighter attacks the nearest enemy unit in reach.
 * Looks for a fight at most every AUTO_ENGAGE.scanMs per unit (staggered by
 * id). Only `playerId`'s units: the AIs and headless matches never run it.
 */
export class EngageSystem {
  private nowMs = 0;
  /** Per unit: when it may look for a fight again. */
  private readonly nextScanAt = new WeakMap<Entity, number>();
  /** Per attack-moving unit: the tile it was last sent on from (no progress from there again means it arrived). */
  private readonly sentFrom = new WeakMap<Entity, string>();

  constructor(
    private readonly world: EcsWorld,
    private readonly options: EngageOptions,
  ) {}

  update(deltaMs: number): void {
    this.nowMs += deltaMs;
    for (const e of [...this.world.with('unit', 'owner', 'position')]) {
      if (e.owner.playerId !== this.options.playerId || e.dying) continue;
      this.walkWaypoints(e);
      this.holdLeash(e);
      if (e.attackMove) this.attackMove(e);
      else if (isFighter(e) && isIdle(e) && this.mayScan(e)) {
        const foe = findEngageTarget(this.world, e, this.options);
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

  private holdLeash(e: Entity): void {
    const fight = e.engage;
    if (!fight) return;
    if (!e.attackIntent) {
      this.world.removeComponent(e, 'engage');
      return;
    }
    if (tileDistance(e.position!, fight.anchor) <= AUTO_ENGAGE.leash) return;
    this.world.removeComponent(e, 'attackIntent');
    this.world.removeComponent(e, 'engage');
    this.halt(e);
    this.nextScanAt.set(e, this.nowMs + AUTO_ENGAGE.leashCooldownMs);
    // Self-defence goes back to its post; an attack-move just marches on.
    if (!e.attackMove) this.world.addComponent(e, 'moveIntent', { target: { tx: fight.anchor.tx, ty: fight.anchor.ty } });
  }

  private attackMove(e: Entity): void {
    if (e.attackIntent) return;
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
      return;
    }
    this.sentFrom.set(e, here);
    this.world.addComponent(e, 'moveIntent', { target: { tx: target.tx, ty: target.ty } });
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

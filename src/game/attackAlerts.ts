import { ALERTS } from '../config/constants';
import type { Entity } from '../ecs/components';
import type { EcsWorld } from '../ecs/world';
import type { TileCoord } from '../iso/coordinates';
import { gameEvents } from './events';

/** One attack alert: where (a building's footprint centre), when (real ms), and whether a building was hit. */
export interface AttackAlert {
  readonly at: TileCoord;
  readonly atMs: number;
  readonly building: boolean;
}

/** Where an alert about `e` points: its tile, or a building's footprint centre. */
function alertTile(e: Entity & { position: TileCoord }): TileCoord {
  const f = e.building?.footprint;
  if (!f) return { tx: e.position.tx, ty: e.position.ty };
  return { tx: e.position.tx + (f.width - 1) / 2, ty: e.position.ty + (f.height - 1) / 2 };
}

const distance = (a: TileCoord, b: TileCoord): number => Math.hypot(a.tx - b.tx, a.ty - b.ty);

/**
 * The "under attack" alerts (M29): diffs the hp of the human's units and
 * buildings once a frame (it never writes the world) and calls `onAlert`
 * for a loss farther than ALERTS.distanceTiles from the camera centre,
 * unless an alert was raised within ALERTS.zoneTiles in the last
 * ALERTS.zoneCooldownMs, or any alert in the last ALERTS.minGapMs. A
 * first sighting (a load, a new unit) is no attack, nor is healing, nor
 * the human deleting its own building (`buildingDeleted`). The king is
 * left to KingWatch (M19), which already warns of its every hurt.
 */
export class AttackAlerts {
  private readonly hp = new Map<Entity, number>();
  /** Every alert younger than ALERTS.zoneCooldownMs (the zone and gap rules). */
  private readonly raised: AttackAlert[] = [];
  /** Buildings the human deleted since the last update: their hp drop is no attack. */
  private readonly deleted = new Set<number>();
  private readonly health;
  private readonly unsubscribe: Array<() => void>;

  constructor(
    world: EcsWorld,
    private readonly humanId: number | undefined,
    private readonly camera: () => TileCoord,
    private readonly onAlert: (alert: AttackAlert) => void,
  ) {
    this.health = world.with('health', 'position', 'owner');
    this.unsubscribe = [
      this.health.onEntityRemoved.subscribe((e) => this.hp.delete(e)),
      gameEvents.on('buildingDeleted', ({ entityId }) => void this.deleted.add(entityId)),
    ];
  }

  /** Once a frame after the systems; `realNowMs` is real time (no alert while paused). */
  update(realNowMs: number): void {
    if (this.humanId === undefined) return;
    while (this.raised[0] && realNowMs - this.raised[0].atMs >= ALERTS.zoneCooldownMs) this.raised.shift();
    let cam: TileCoord | null = null;
    for (const e of this.health) {
      if (e.owner.playerId !== this.humanId) {
        this.hp.delete(e);
        continue;
      }
      const prev = this.hp.get(e);
      const cur = e.health.current;
      this.hp.set(e, cur);
      if (prev === undefined || cur >= prev) continue;
      if ((e.id !== undefined && this.deleted.has(e.id)) || e.unit?.unitType === 'king') continue;
      cam ??= this.camera();
      const at = alertTile(e);
      if (distance(at, cam) <= ALERTS.distanceTiles || !this.allowed(at, realNowMs)) continue;
      const alert: AttackAlert = { at, atMs: realNowMs, building: !!e.building };
      this.raised.push(alert);
      this.onAlert(alert);
    }
    this.deleted.clear();
  }

  private allowed(at: TileCoord, nowMs: number): boolean {
    return this.raised.every(
      (a) => nowMs - a.atMs >= ALERTS.minGapMs && (nowMs - a.atMs >= ALERTS.zoneCooldownMs || distance(a.at, at) > ALERTS.zoneTiles),
    );
  }

  destroy(): void {
    for (const off of this.unsubscribe.splice(0)) off();
  }
}

/**
 * The jump key's walk through the alerts (M29): the newest first, then each
 * older one (only those younger than ALERTS.keepMs), wrapping round. A new
 * alert restarts the walk at the newest.
 */
export class AlertCursor {
  private newestMs: number | null = null;
  private index = -1;

  /** `alerts` oldest first (as the UI store keeps them); null when none is fresh. */
  next(alerts: readonly AttackAlert[], nowMs: number): AttackAlert | null {
    const fresh = alerts.filter((a) => nowMs - a.atMs < ALERTS.keepMs).reverse();
    const newest = fresh[0];
    if (!newest) {
      this.newestMs = null;
      this.index = -1;
      return null;
    }
    if (newest.atMs !== this.newestMs) {
      this.newestMs = newest.atMs;
      this.index = -1;
    }
    this.index = (this.index + 1) % fresh.length;
    return fresh[this.index] ?? null;
  }
}

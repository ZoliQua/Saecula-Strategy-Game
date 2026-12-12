import type { With } from 'miniplex';
import type { TileCoord } from '../../iso/coordinates';
import type { MapData } from '../../map/MapData';
import { UNLIMITED_PATHS, type PathAllowance } from '../../map/pathBudget';
import { FARM_BALANCE, REPATH_RETRY_MS, TRAINER_BUILDINGS } from '../../config/balance';
import { BUILDING_SPECS, towerAttacker } from '../archetypes/building';
import type { Entity } from '../components';
import { onFootprintRing } from '../footprint';
import { faceToward } from './facing';
import { planToFootprintRing } from './walkToRing';
import type { EcsWorld } from '../world';
import { gameEvents } from '../../game/events';
import { buildSpeedMultiplier } from '../../game/modifiers';
import type { PlayerManager } from '../../game/PlayerManager';

/** How far (tiles) from the finished segment a builder looks for the next wall segment. */
const CHAIN_RADIUS = 3;

type Builder = With<Entity, 'position' | 'movable' | 'buildCommand' | 'owner'>;
type Site = With<
  Entity,
  'position' | 'building' | 'underConstruction' | 'health'
>;

/**
 * Advances building construction when assigned villagers are adjacent
 * to the site. One builder contributes 1 builder-second per real
 * second; multiple builders stack. On completion, the building's HP
 * is topped up and `underConstruction` + `buildCommand` tags drop.
 */
export class ConstructionSystem {
  private readonly world: EcsWorld;
  private readonly mapData: MapData;
  /** Clock and per-builder earliest next repath, so enclosed sites are not re-planned every tick. */
  private nowMs = 0;
  private readonly repathAt = new WeakMap<object, number>();

  constructor(
    world: EcsWorld,
    mapData: MapData,
    private readonly paths: PathAllowance = UNLIMITED_PATHS,
    private readonly players: PlayerManager | null = null,
  ) {
    this.world = world;
    this.mapData = mapData;
  }

  update(deltaMs: number): void {
    this.nowMs += deltaMs;
    const dt = deltaMs / 1000;
    const builders = this.world.with('position', 'movable', 'buildCommand', 'owner');
    const sites = new Map<number, Site>();
    for (const s of this.world.with('building', 'underConstruction', 'health', 'position')) {
      // A destroyed (dying) site can't be worked on: its builders are released below.
      if (s.id !== undefined && !(s as Entity).dying) sites.set(s.id, s);
    }

    for (const b of [...builders]) {
      if (!b.buildCommand) continue; // released earlier this tick
      const site = sites.get(b.buildCommand.targetId);
      if (!site || !site.underConstruction) {
        this.nextOrRelease(b, sites);
        continue;
      }
      // A builder on blocked ground (another foundation laid over it) steps out first.
      if (!isAdjacentToFootprint(b.position, site) || !this.mapData.isPassable(b.position.tx, b.position.ty)) {
        if (b.movable.path.length === 0) {
          this.walkToSite(b, site);
        }
        continue;
      }
      // Adjacent — contribute build time.
      b.movable.path = [];
      b.movable.progress = 0;
      faceToward(b as Entity, site as Entity);
      const owner = this.players?.get(b.owner.playerId);
      site.underConstruction.elapsed += owner ? dt * buildSpeedMultiplier(owner) : dt;
      const pct = Math.min(
        1,
        site.underConstruction.elapsed / site.underConstruction.totalTime,
      );
      site.health.current = Math.max(
        1,
        Math.round(site.health.max * pct),
      );
      if (pct >= 1) {
        this.complete(site);
        sites.delete(site.id!);
        this.moveBuildersOn(site, builders, sites);
      }
    }
  }

  private complete(site: Site): void {
    const spec = BUILDING_SPECS[site.building.type];
    this.world.removeComponent(site as Entity, 'underConstruction');
    site.health.current = site.health.max;
    if (site.owner && site.id !== undefined) {
      gameEvents.emit('buildingCompleted', { world: this.world, playerId: site.owner.playerId, entityId: site.id, buildingType: site.building.type });
    }
    if (spec.dropoffAccepts && !(site as Entity).resourceDropoff) {
      this.world.addComponent(site as Entity, 'resourceDropoff', {
        accepts: spec.dropoffAccepts,
      });
    }
    if (site.building.type === 'tower' && !(site as Entity).attacker) {
      this.world.addComponent(site as Entity, 'attacker', towerAttacker());
    }
    if (site.building.type === 'farm') {
      // Farms are harvestable, self-regrowing food sources (FarmRegenSystem).
      this.world.addComponent(site as Entity, 'resourceNode', {
        type: 'food',
        amount: FARM_BALANCE.capacity,
        maxAmount: FARM_BALANCE.capacity,
      });
    }
    if (TRAINER_BUILDINGS.has(site.building.type) && !(site as Entity).trainingQueue) {
      this.world.addComponent(site as Entity, 'trainingQueue', {
        entries: [],
        maxQueue: 5,
      });
    }
  }

  /**
   * A finished wall segment hands its builders to the nearest unfinished
   * segment of the same owner nearby (so a dragged line is built through);
   * then a builder takes its next queued site (M28), else it is released.
   */
  private moveBuildersOn(done: Site, builders: Iterable<Builder>, sites: ReadonlyMap<number, Site>): void {
    for (const b of [...builders]) {
      if (!b.buildCommand || b.buildCommand.targetId !== done.id) continue;
      const next =
        done.building.type === 'wall' ? this.nearestWallSite(done, b.position, b.owner.playerId) : null;
      if (next?.id !== undefined) b.buildCommand.targetId = next.id;
      else this.nextOrRelease(b, sites);
    }
  }

  /**
   * The builder's next queued site (M28) that is still an own, unfinished
   * site; with none left the build command and the queue drop. Only the
   * human's Shift placements fill a queue, so an AI builder is simply released.
   */
  private nextOrRelease(b: Builder, sites: ReadonlyMap<number, Site>): void {
    const queue = (b as Entity).buildQueue;
    while (queue && queue.length > 0) {
      const id = queue.shift()!;
      const site = sites.get(id);
      if (site && site.owner?.playerId === b.owner.playerId) {
        b.buildCommand.targetId = id;
        b.movable.path = [];
        b.movable.progress = 0;
        if (queue.length === 0) this.world.removeComponent(b as Entity, 'buildQueue');
        return;
      }
    }
    if (queue) this.world.removeComponent(b as Entity, 'buildQueue');
    this.world.removeComponent(b as Entity, 'buildCommand');
  }

  private nearestWallSite(done: Site, from: TileCoord, playerId: number): Site | null {
    let best: Site | null = null;
    let bestD = Infinity;
    for (const s of this.world.with('building', 'underConstruction', 'health', 'position', 'owner')) {
      if (s.building.type !== 'wall' || s.owner.playerId !== playerId || s.id === done.id) continue;
      const fromDone = Math.max(Math.abs(s.position.tx - done.position.tx), Math.abs(s.position.ty - done.position.ty));
      if (fromDone > CHAIN_RADIUS) continue;
      const d = Math.abs(s.position.tx - from.tx) + Math.abs(s.position.ty - from.ty);
      if (d < bestD) {
        bestD = d;
        best = s as Site;
      }
    }
    return best;
  }

  private walkToSite(b: Builder, site: Site): void {
    if ((this.repathAt.get(b) ?? 0) > this.nowMs) return;
    const plan = planToFootprintRing(this.world, this.mapData, this.paths, b, site.position, site.building.footprint);
    if (plan === 'failed') this.repathAt.set(b, this.nowMs + REPATH_RETRY_MS);
  }
}

/** On the ring of tiles around the footprint (not inside it: a builder on its own site steps out first). */
function isAdjacentToFootprint(v: TileCoord, site: Site): boolean {
  return onFootprintRing(v, site.position, site.building.footprint);
}


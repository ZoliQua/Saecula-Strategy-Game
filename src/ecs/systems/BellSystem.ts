import { BELL, BUILDING_BALANCE } from '../../config/balance';
import { ejectShelter, isShelter, nearestShelter, resumeWork, shelterAttacker, shelterLoads, shelterPierce } from '../../game/bell';
import type { MapData } from '../../map/MapData';
import { UNLIMITED_PATHS, type PathAllowance } from '../../map/pathBudget';
import type { Entity } from '../components';
import { onFootprintRing } from '../footprint';
import type { EcsWorld } from '../world';
import { findEntityById } from './gathering/gatherQueries';
import { planToFootprintRing } from './walkToRing';

/** How many times a sheltering villager re-plans toward the same town centre before it gives up (a cut-off one). */
const MAX_PLANS = 6;

/**
 * The town bell (M36, game/bell): walks each sheltering villager to the ring
 * of its town centre and takes it inside (out of the world, into the
 * building's `cargo`, whole), re-targets one whose shelter fell or filled up
 * (back to work when none is left), lets everyone out of a fallen town centre,
 * and keeps each town centre's attack and sight in step with how many are inside (a
 * tower-like `attacker` while anyone is, none while empty; TowerCombatSystem
 * and CombatSystem do the shooting).
 */
export class BellSystem {
  /** The town centre each walker planned its way to, and how many times (a new target starts afresh). */
  private readonly plans = new WeakMap<Entity, { readonly buildingId: number; count: number }>();

  constructor(
    private readonly world: EcsWorld,
    private readonly map: MapData,
    private readonly paths: PathAllowance = UNLIMITED_PATHS,
  ) {}

  update(): void {
    for (const b of [...this.world.with('building', 'cargo')]) {
      // A fallen town centre lets those inside out anywhere on the map (never lost with it), idle; walkers move on in walk().
      if (b.building.type === 'town_center' && b.dying && b.cargo.units.length > 0) {
        ejectShelter(this.world, this.map, b, false, Math.max(this.map.width, this.map.height));
      }
    }
    for (const v of [...this.world.with('shelter', 'position', 'owner')]) this.walk(v);
    for (const b of this.world.with('building')) {
      if (b.building.type !== 'town_center') continue;
      const inside = b.dying ? 0 : (b.cargo?.units.length ?? 0);
      // Sight: BELL.sight while occupied, the town centre's own otherwise (only ever written when it changes).
      const sight = inside > 0 ? Math.max(BELL.sight, BUILDING_BALANCE.town_center.los) : BUILDING_BALANCE.town_center.los;
      if (b.fogEmitter && b.fogEmitter.sightRange !== sight) b.fogEmitter.sightRange = sight;
      if (inside > 0) {
        if (b.attacker?.pierceAtk !== shelterPierce(inside)) {
          const attacker = shelterAttacker(inside, b.attacker?.cooldownRemaining ?? 0);
          if (b.attacker) Object.assign(b.attacker, attacker);
          else this.world.addComponent(b, 'attacker', attacker);
        }
      } else if (b.attacker) {
        this.world.removeComponent(b, 'attacker');
        if (b.attackIntent) this.world.removeComponent(b, 'attackIntent');
      }
    }
  }

  private walk(v: Entity & Required<Pick<Entity, 'shelter' | 'position' | 'owner'>>): void {
    if (v.dying) {
      this.world.removeComponent(v, 'shelter');
      return;
    }
    const playerId = v.owner.playerId;
    let tc = findEntityById(this.world, v.shelter.buildingId);
    if (!isShelter(tc, playerId) || (tc.cargo?.units.length ?? 0) >= BELL.capacity) {
      const load = shelterLoads(this.world);
      load.set(v.shelter.buildingId, (load.get(v.shelter.buildingId) ?? 1) - 1);
      const next = nearestShelter(this.world, playerId, v.position, load);
      if (!next || next.id === undefined || next.id === v.shelter.buildingId) {
        this.giveUp(v);
        return;
      }
      v.shelter.buildingId = next.id;
      tc = next;
    }
    const shelter = tc as Entity & Required<Pick<Entity, 'position' | 'building'>>;
    const fp = shelter.building.footprint;
    if (onFootprintRing(v.position, shelter.position, fp)) {
      this.stow(v, shelter);
      return;
    }
    const walking = !!v.moveIntent || (v.movable?.path.length ?? 0) > 0;
    if (walking || !v.movable) return;
    let plan = this.plans.get(v);
    if (!plan || plan.buildingId !== shelter.id) this.plans.set(v, (plan = { buildingId: shelter.id!, count: 0 }));
    if (plan.count >= MAX_PLANS) {
      this.giveUp(v);
      return;
    }
    const result = planToFootprintRing(this.world, this.map, this.paths, v as Entity & Required<Pick<Entity, 'position' | 'movable'>>, shelter.position, fp);
    if (result === 'failed') this.giveUp(v);
    else if (result === 'planned') plan.count++;
  }

  /** No shelter to reach: the villager goes back to the work it left. */
  private giveUp(v: Entity & Required<Pick<Entity, 'shelter'>>): void {
    const resume = v.shelter.resume;
    this.world.removeComponent(v, 'shelter');
    this.plans.delete(v);
    resumeWork(this.world, v, resume);
  }

  /** The villager leaves the world into the town centre's cargo, whole (still carrying its load, deselected). */
  private stow(v: Entity, tc: Entity): void {
    if (v.movable) {
      v.movable.path = [];
      v.movable.progress = 0;
    }
    if (v.moveIntent) this.world.removeComponent(v, 'moveIntent');
    if (v.selectable) v.selectable.selected = false;
    this.plans.delete(v);
    this.world.remove(v);
    if (tc.cargo) tc.cargo.units.push(v);
    else this.world.addComponent(tc, 'cargo', { units: [v] });
  }
}

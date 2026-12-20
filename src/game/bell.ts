import { BELL } from '../config/balance';
import type { TileCoord } from '../iso/coordinates';
import type { MapData } from '../map/MapData';
import type { Entity, ShelterResume } from '../ecs/components';
import { clearUnitOrders } from '../ecs/orders';
import type { EcsWorld } from '../ecs/world';
import { findEntityById } from '../ecs/systems/gathering/gatherQueries';
import { distanceToFootprint } from './landmarks';

/**
 * The town bell (M36): the human's villagers near a town centre take shelter
 * in the nearest own finished town centre with room (kept whole in its
 * `cargo`, like a transport's, M14), which shoots while anyone is inside; the
 * all-clear lets them out to go back to their work. Only the human rings it,
 * so AI matches never reach any of this.
 */

/** A town centre `playerId` can shelter villagers in: own, finished, standing. */
export function isShelter(b: Entity | undefined, playerId: number): b is Entity & Required<Pick<Entity, 'position' | 'building' | 'owner'>> {
  return (
    b?.building?.type === 'town_center' &&
    !!b.position &&
    b.owner?.playerId === playerId &&
    !b.underConstruction &&
    !b.dying &&
    (b.health?.current ?? 0) > 0
  );
}

/** A villager that may answer the bell: own, living, in the world. */
function mayShelter(v: Entity, playerId: number): v is Entity & Required<Pick<Entity, 'position'>> {
  return v.unit?.unitType === 'villager' && v.owner?.playerId === playerId && !!v.position && !v.dying;
}

/** How many villagers shelter in each town centre (by id): inside it plus those on their way. */
export function shelterLoads(world: EcsWorld): Map<number, number> {
  const out = new Map<number, number>();
  for (const b of world.with('building', 'cargo')) {
    if (b.building.type === 'town_center' && b.id !== undefined) out.set(b.id, b.cargo.units.length);
  }
  for (const v of world.with('shelter')) out.set(v.shelter.buildingId, (out.get(v.shelter.buildingId) ?? 0) + 1);
  return out;
}

/** The town centre's shelter as the selection panel shows it: inside, and on their way. */
export function shelterLoad(world: EcsWorld, tc: Entity): { inside: number; heading: number } {
  let heading = 0;
  for (const v of world.with('shelter')) if (v.shelter.buildingId === tc.id) heading++;
  return { inside: tc.cargo?.units.length ?? 0, heading };
}

/** The nearest own shelter to `at` with room (`load` counts each one's villagers), nearest footprint first, then id; null when all are full. */
export function nearestShelter(world: EcsWorld, playerId: number, at: TileCoord, load: ReadonlyMap<number, number>): Entity | null {
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const b of world.with('building', 'position', 'owner')) {
    if (!isShelter(b, playerId) || b.id === undefined) continue;
    if ((load.get(b.id) ?? 0) >= BELL.capacity) continue;
    const d = distanceToFootprint(at, b.position, b.building.footprint);
    if (d < bestD || (d === bestD && b.id < (best?.id ?? Infinity))) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** What `v` is doing now that the all-clear should bring back: gathering, building, repairing; null for anything else. */
export function workOf(v: Entity): ShelterResume | null {
  const nodeId = v.gatherer?.targetNodeId ?? v.gatherIntent?.nodeId;
  if (nodeId !== undefined) return { kind: 'gather', nodeId };
  if (v.buildCommand) return { kind: 'build', siteId: v.buildCommand.targetId };
  if (v.repairIntent) return { kind: 'repair', targetId: v.repairIntent.targetId };
  return null;
}

/**
 * Rings the bell of `tc` for `playerId`: every own villager within BELL.radius
 * tiles of its footprint (not already sheltering) drops its work and heads for
 * the nearest own shelter with room, nearest villagers first. Returns how many
 * set off, and whether any stayed because every shelter was full.
 */
export function ringBell(world: EcsWorld, tc: Entity, playerId: number): { sent: number; full: number } {
  if (!isShelter(tc, playerId)) return { sent: 0, full: 0 };
  const load = shelterLoads(world);
  const near = [...world.with('unit', 'position', 'owner')]
    .filter((v) => mayShelter(v, playerId) && !v.shelter)
    .map((v) => ({ v, d: distanceToFootprint(v.position, tc.position, tc.building.footprint) }))
    .filter(({ d }) => d <= BELL.radius)
    .sort((a, b) => a.d - b.d || (a.v.id ?? 0) - (b.v.id ?? 0));
  let sent = 0;
  let full = 0;
  for (const { v } of near) {
    const shelter = nearestShelter(world, playerId, v.position, load);
    if (!shelter || shelter.id === undefined) {
      full++;
      continue;
    }
    const resume = workOf(v);
    clearUnitOrders(world, v);
    if (v.movable) {
      v.movable.path = [];
      v.movable.progress = 0;
    }
    world.addComponent(v, 'shelter', { buildingId: shelter.id, resume });
    load.set(shelter.id, (load.get(shelter.id) ?? 0) + 1);
    sent++;
  }
  return { sent, full };
}

/** Sends `v` back to its saved work when that target is still there (a node with stock, an own site, a damaged building); else it stays idle. */
export function resumeWork(world: EcsWorld, v: Entity, resume: ShelterResume | null): void {
  if (!resume) return;
  const target = findEntityById(world, resume.kind === 'gather' ? resume.nodeId : resume.kind === 'build' ? resume.siteId : resume.targetId);
  if (!target || target.dying) return;
  if (resume.kind === 'gather') {
    if ((target.resourceNode?.amount ?? 0) > 0) world.addComponent(v, 'gatherIntent', { nodeId: resume.nodeId });
  } else if (resume.kind === 'build') {
    if (target.underConstruction && target.owner?.playerId === v.owner?.playerId) world.addComponent(v, 'buildCommand', { targetId: resume.siteId });
  } else if (target.building && !target.underConstruction && target.health && target.health.current < target.health.max) {
    world.addComponent(v, 'repairIntent', { targetId: resume.targetId, costCarry: { food: 0, wood: 0, gold: 0 }, hpCarry: 0 });
  }
}

/**
 * Lets everyone out of `tc` onto the free tiles nearest its footprint, and
 * stops those still on their way; with `resume` each goes back to its work.
 * Returns how many were let out or stopped. Units with no free tile within
 * reach stay inside.
 */
export function releaseShelter(world: EcsWorld, map: MapData, tc: Entity, resume: boolean): number {
  let count = 0;
  for (const v of [...world.with('shelter')]) {
    if (v.shelter.buildingId !== tc.id) continue;
    const back = v.shelter.resume;
    world.removeComponent(v, 'shelter');
    if (resume) resumeWork(world, v, back);
    count++;
  }
  return count + ejectShelter(world, map, tc, resume, BELL.radius);
}

/**
 * Puts the villagers inside `tc` onto the passable tiles nearest its footprint
 * (at most `maxRings` rings out), with `resume` back to their work; those with
 * no tile stay inside. Returns how many came out. Walkers heading here are
 * left alone (a fallen town centre: BellSystem moves them on to the next one).
 */
export function ejectShelter(world: EcsWorld, map: MapData, tc: Entity, resume: boolean, maxRings: number): number {
  let count = 0;
  const inside = tc.cargo?.units ?? [];
  if (inside.length === 0 || !tc.position || !tc.building) return count;
  const spots = freeTilesAround(map, tc.position, tc.building.footprint, inside.length, maxRings);
  const stay: Entity[] = [];
  inside.forEach((u, i) => {
    const spot = spots[i];
    if (!spot) {
      stay.push(u);
      return;
    }
    const back = u.shelter?.resume ?? null;
    delete u.shelter;
    u.position = { tx: spot.tx, ty: spot.ty };
    if (u.movable) {
      u.movable.path = [];
      u.movable.progress = 0;
    }
    world.add(u);
    if (resume) resumeWork(world, u, back);
    count++;
  });
  tc.cargo!.units = stay;
  return count;
}

/** Up to `n` passable tiles on the rings around a footprint, nearest ring first (at most `maxRings` rings out). */
export function freeTilesAround(map: MapData, origin: TileCoord, fp: { width: number; height: number }, n: number, maxRings: number = BELL.radius): TileCoord[] {
  const out: TileCoord[] = [];
  for (let r = 1; r <= maxRings && out.length < n; r++) {
    for (let ty = origin.ty - r; ty <= origin.ty + fp.height - 1 + r && out.length < n; ty++) {
      for (let tx = origin.tx - r; tx <= origin.tx + fp.width - 1 + r && out.length < n; tx++) {
        if (distanceToFootprint({ tx, ty }, origin, fp) !== r) continue;
        if (map.isPassable(tx, ty)) out.push({ tx, ty });
      }
    }
  }
  return out;
}

/** The pierce damage of a town centre's arrow with `inside` villagers sheltering in it. */
export function shelterPierce(inside: number): number {
  return BELL.pierceBase + Math.floor(inside / BELL.pierceEvery);
}

/** A sheltering town centre's attack (range from the footprint centre, like a fort's), keeping its running cooldown. */
export function shelterAttacker(inside: number, cooldownRemaining = 0): NonNullable<Entity['attacker']> {
  return {
    meleeAtk: 0,
    pierceAtk: shelterPierce(inside),
    bonusVsCavalry: 0,
    range: BELL.range,
    cooldownMs: BELL.cooldownMs,
    cooldownRemaining,
  };
}


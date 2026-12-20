import { describe, expect, it } from 'vitest';
import { BELL, BUILDING_BALANCE } from '../../config/balance';
import { isShelter, releaseShelter, ringBell, shelterLoad, shelterPierce } from '../../game/bell';
import { applyDamage, killEntity } from '../../game/kill';
import { isShootingBuilding } from '../../game/landmarks';
import { isIdle } from '../../game/engage';
import { computePopulation } from '../../game/population';
import { gameEvents } from '../../game/events';
import { MapData } from '../../map/MapData';
import { TERRAIN } from '../../map/TerrainTypes';
import { activityOf } from '../../stats/villagerActivity';
import { createBuilding } from '../archetypes/building';
import { createUnit } from '../archetypes/createUnit';
import { createResourceNode } from '../archetypes/resource';
import { createVillager } from '../archetypes/villager';
import type { Entity } from '../components';
import { clearUnitOrders } from '../orders';
import { createEcsWorld } from '../world';
import { BellSystem } from './BellSystem';
import { MovementSystem } from './MovementSystem';
import { PathfindingSystem } from './PathfindingSystem';
import { TowerCombatSystem } from './TowerCombatSystem';

function setup() {
  const map = new MapData(48, 48, TERRAIN.grass);
  const world = createEcsWorld();
  const tc = createBuilding(world, { type: 'town_center', origin: { tx: 10, ty: 10 }, playerId: 1, mapData: map });
  const bell = new BellSystem(world, map);
  const pathfinding = new PathfindingSystem(world, map);
  const movement = new MovementSystem(world, null, map);
  const tick = (ms = 100) => {
    bell.update();
    pathfinding.update();
    movement.update(ms);
  };
  const run = (ms: number) => {
    for (let t = 0; t < ms; t += 100) tick(100);
  };
  return { map, world, tc, bell, tick, run };
}

const inWorld = (world: ReturnType<typeof createEcsWorld>, e: Entity) => world.has(e);

describe('town bell: ringing', () => {
  it('sends own villagers within BELL.radius to the town centre, keeps the far and the enemy ones at work', () => {
    const { world, tc } = setup();
    const near = createVillager(world, { tile: { tx: 16, ty: 11 }, playerId: 1 });
    const far = createVillager(world, { tile: { tx: 10 + 2 + BELL.radius + 2, ty: 11 }, playerId: 1 });
    const enemy = createVillager(world, { tile: { tx: 15, ty: 11 }, playerId: 2 });
    expect(ringBell(world, tc, 1)).toEqual({ sent: 1, full: 0 });
    expect(near.shelter?.buildingId).toBe(tc.id);
    expect(far.shelter).toBeUndefined();
    expect(enemy.shelter).toBeUndefined();
  });

  it('remembers the gathering node, the building site and the repair target', () => {
    const { world, tc, map } = setup();
    const tree = createResourceNode(world, { type: 'wood', tile: { tx: 18, ty: 10 } });
    const site = createBuilding(world, { type: 'house', origin: { tx: 18, ty: 14 }, playerId: 1, mapData: map, underConstruction: true });
    const gatherer = createVillager(world, { tile: { tx: 17, ty: 10 }, playerId: 1 });
    world.addComponent(gatherer, 'gatherIntent', { nodeId: tree.id! });
    const builder = createVillager(world, { tile: { tx: 17, ty: 14 }, playerId: 1 });
    world.addComponent(builder, 'buildCommand', { targetId: site.id! });
    const idle = createVillager(world, { tile: { tx: 14, ty: 14 }, playerId: 1 });
    ringBell(world, tc, 1);
    expect(gatherer.shelter?.resume).toEqual({ kind: 'gather', nodeId: tree.id });
    expect(gatherer.gatherIntent).toBeUndefined();
    expect(builder.shelter?.resume).toEqual({ kind: 'build', siteId: site.id });
    expect(builder.buildCommand).toBeUndefined();
    expect(idle.shelter?.resume).toBeNull();
  });

  it('fills to BELL.capacity, the nearest first; the rest keep working', () => {
    const { world, tc } = setup();
    const vs = Array.from({ length: BELL.capacity + 2 }, (_, i) => createVillager(world, { tile: { tx: 14 + i, ty: 11 }, playerId: 1 }));
    expect(ringBell(world, tc, 1)).toEqual({ sent: BELL.capacity, full: 2 });
    expect(vs.filter((v) => v.shelter)).toHaveLength(BELL.capacity);
    // The two left out are the farthest.
    expect(vs.slice(-2).every((v) => !v.shelter)).toBe(true);
  });

  it('a full town centre sends the overflow to the next own one with room', () => {
    const { world, tc, map } = setup();
    const second = createBuilding(world, { type: 'town_center', origin: { tx: 30, ty: 10 }, playerId: 1, mapData: map });
    for (let i = 0; i < BELL.capacity + 1; i++) createVillager(world, { tile: { tx: 14 + (i % 5), ty: 15 + Math.floor(i / 5) }, playerId: 1 });
    expect(ringBell(world, tc, 1)).toEqual({ sent: BELL.capacity + 1, full: 0 });
    expect(shelterLoad(world, tc).heading).toBe(BELL.capacity);
    expect(shelterLoad(world, second).heading).toBe(1);
  });

  it('only a finished own town centre rings', () => {
    const { world, map } = setup();
    const site = createBuilding(world, { type: 'town_center', origin: { tx: 30, ty: 30 }, playerId: 1, mapData: map, underConstruction: true });
    const enemy = createBuilding(world, { type: 'town_center', origin: { tx: 30, ty: 10 }, playerId: 2, mapData: map });
    createVillager(world, { tile: { tx: 29, ty: 29 }, playerId: 1 });
    expect(isShelter(site, 1)).toBe(false);
    expect(isShelter(enemy, 1)).toBe(false);
    expect(ringBell(world, site, 1).sent).toBe(0);
    expect(ringBell(world, enemy, 1).sent).toBe(0);
  });
});

describe('town bell: sheltering', () => {
  it('a villager walks to the ring, leaves the world into the cargo, and still counts for population', () => {
    const { world, tc, run } = setup();
    const v = createVillager(world, { tile: { tx: 20, ty: 11 }, playerId: 1 });
    expect(activityOf(v, new Map())).toBe('idle');
    ringBell(world, tc, 1);
    expect(activityOf(v, new Map())).toBe('other');
    expect(isIdle(v)).toBe(false);
    run(15_000);
    expect(inWorld(world, v)).toBe(false);
    expect(tc.cargo?.units).toEqual([v]);
    expect(v.shelter).toBeDefined();
    expect(computePopulation(world.entities, 1, 0).current).toBe(1);
  });

  it('a sheltered villager keeps its load', () => {
    const { world, tc, run } = setup();
    const v = createVillager(world, { tile: { tx: 14, ty: 11 }, playerId: 1 });
    v.gatherer!.carryingType = 'wood';
    v.gatherer!.carrying = 7;
    ringBell(world, tc, 1);
    run(5000);
    expect(tc.cargo?.units[0]?.gatherer).toMatchObject({ carryingType: 'wood', carrying: 7 });
  });

  it('a new order cancels the walk', () => {
    const { world, tc, tick } = setup();
    const v = createVillager(world, { tile: { tx: 20, ty: 11 }, playerId: 1 });
    ringBell(world, tc, 1);
    tick();
    clearUnitOrders(world, v);
    world.addComponent(v, 'moveIntent', { target: { tx: 25, ty: 25 } });
    expect(v.shelter).toBeUndefined();
    expect(shelterLoad(world, tc)).toEqual({ inside: 0, heading: 0 });
  });

  it('when the target town centre falls on the way, the walker goes back to work', () => {
    const { world, tc, tick } = setup();
    const tree = createResourceNode(world, { type: 'wood', tile: { tx: 22, ty: 11 } });
    const v = createVillager(world, { tile: { tx: 21, ty: 11 }, playerId: 1 });
    world.addComponent(v, 'gatherIntent', { nodeId: tree.id! });
    ringBell(world, tc, 1);
    tick();
    killEntity(world, tc as Entity & { health: { current: number; max: number } });
    tick();
    expect(v.shelter).toBeUndefined();
    expect(v.gatherIntent?.nodeId).toBe(tree.id);
  });
});

describe('town bell: the town centre shoots', () => {
  it('has no attack while empty; with villagers inside it shoots, stronger the more there are', () => {
    const { world, tc, run, bell } = setup();
    expect(tc.attacker).toBeUndefined();
    expect(isShootingBuilding(tc)).toBe(false);
    const vs = [0, 1, 2, 3].map((i) => createVillager(world, { tile: { tx: 13 + i, ty: 14 }, playerId: 1 }));
    ringBell(world, tc, 1);
    run(6000);
    expect(tc.cargo?.units).toHaveLength(4);
    expect(tc.attacker?.pierceAtk).toBe(shelterPierce(4));
    expect(shelterPierce(4)).toBe(BELL.pierceBase + 2);
    expect(tc.attacker?.range).toBe(BELL.range);
    expect(isShootingBuilding(tc)).toBe(true);
    // Occupied, it sees far enough to shoot what it can reach (the villagers inside reveal nothing).
    expect(tc.fogEmitter?.sightRange).toBe(BELL.sight);
    const enemy = createUnit(world, { type: 'swordsman', tile: { tx: 15, ty: 11 }, playerId: 2 });
    new TowerCombatSystem(world, () => null).update(300);
    expect(tc.attackIntent?.targetId).toBe(enemy.id);
    releaseShelter(world, new MapData(48, 48, TERRAIN.grass), tc, false);
    bell.update();
    expect(tc.attacker).toBeUndefined();
    expect(tc.attackIntent).toBeUndefined();
    expect(tc.fogEmitter?.sightRange).toBe(BUILDING_BALANCE.town_center.los);
    expect(vs.every((v) => inWorld(world, v))).toBe(true);
  });
});

describe('town bell: all-clear and a fallen town centre', () => {
  it('the all-clear lets everyone out onto free tiles and back to their work', () => {
    const { world, tc, map, run } = setup();
    const tree = createResourceNode(world, { type: 'wood', tile: { tx: 18, ty: 18 } });
    const a = createVillager(world, { tile: { tx: 17, ty: 18 }, playerId: 1 });
    world.addComponent(a, 'gatherIntent', { nodeId: tree.id! });
    const b = createVillager(world, { tile: { tx: 14, ty: 14 }, playerId: 1 });
    ringBell(world, tc, 1);
    run(12_000);
    expect(tc.cargo?.units).toHaveLength(2);
    expect(releaseShelter(world, map, tc, true)).toBe(2);
    expect(tc.cargo?.units).toEqual([]);
    for (const v of [a, b]) {
      expect(inWorld(world, v)).toBe(true);
      expect(v.shelter).toBeUndefined();
      expect(map.isPassable(v.position!.tx, v.position!.ty)).toBe(true);
    }
    expect(a.position).not.toEqual(b.position);
    expect(a.gatherIntent?.nodeId).toBe(tree.id);
    expect(b.gatherIntent).toBeUndefined();
  });

  it('the all-clear stops those still on their way, and they resume', () => {
    const { world, tc, map, tick } = setup();
    const tree = createResourceNode(world, { type: 'gold', tile: { tx: 26, ty: 11 } });
    const v = createVillager(world, { tile: { tx: 25, ty: 11 }, playerId: 1 });
    world.addComponent(v, 'gatherIntent', { nodeId: tree.id! });
    ringBell(world, tc, 1);
    tick();
    expect(releaseShelter(world, map, tc, true)).toBe(1);
    expect(v.shelter).toBeUndefined();
    expect(v.gatherIntent?.nodeId).toBe(tree.id);
  });

  it('a depleted node is not resumed: the villager stands idle', () => {
    const { world, tc, map, run } = setup();
    const tree = createResourceNode(world, { type: 'wood', tile: { tx: 16, ty: 16 } });
    const v = createVillager(world, { tile: { tx: 15, ty: 16 }, playerId: 1 });
    world.addComponent(v, 'gatherIntent', { nodeId: tree.id! });
    ringBell(world, tc, 1);
    run(8000);
    world.remove(tree);
    releaseShelter(world, map, tc, true);
    expect(v.gatherIntent).toBeUndefined();
  });

  it('a destroyed town centre lets its sheltered villagers out alive, idle, and loses nobody', () => {
    const { world, tc, run, tick } = setup();
    const vs = [0, 1, 2].map((i) => createVillager(world, { tile: { tx: 14 + i, ty: 15 }, playerId: 1 }));
    ringBell(world, tc, 1);
    run(8000);
    expect(tc.cargo?.units).toHaveLength(3);
    const lost: number[] = [];
    const off = gameEvents.on('entityKilled', (e) => lost.push(e.victimOwnerId));
    applyDamage(world, tc as Entity & { health: { current: number; max: number } }, tc.health!.current + 1, 2);
    off();
    expect(tc.dying).toBeDefined();
    tick();
    for (const v of vs) {
      expect(inWorld(world, v)).toBe(true);
      expect(v.shelter).toBeUndefined();
      expect(v.dying).toBeUndefined();
    }
    // Only the town centre itself was lost, no villager with it.
    expect(lost).toEqual([1]);
    expect(computePopulation(world.entities, 1, 0).current).toBe(3);
  });

  it('when an occupied town centre falls, those still on their way move on to the next one with room', () => {
    const { world, tc, map, run, tick } = setup();
    const second = createBuilding(world, { type: 'town_center', origin: { tx: 34, ty: 10 }, playerId: 1, mapData: map });
    const inside = createVillager(world, { tile: { tx: 14, ty: 11 }, playerId: 1 });
    ringBell(world, tc, 1);
    run(3000);
    expect(tc.cargo?.units).toEqual([inside]);
    const walker = createVillager(world, { tile: { tx: 26, ty: 11 }, playerId: 1 });
    world.addComponent(walker, 'shelter', { buildingId: tc.id!, resume: null });
    killEntity(world, tc as Entity & { health: { current: number; max: number } });
    tick();
    expect(inWorld(world, inside)).toBe(true);
    expect(inside.shelter).toBeUndefined();
    expect(walker.shelter?.buildingId).toBe(second.id);
  });

  it('a fallen town centre with no free tile nearby still lets its villagers out, farther away', () => {
    const { world, tc, map, run, tick } = setup();
    const v = createVillager(world, { tile: { tx: 14, ty: 11 }, playerId: 1 });
    ringBell(world, tc, 1);
    run(3000);
    expect(inWorld(world, v)).toBe(false);
    // Block every tile within BELL.radius rings of the footprint.
    for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) if (tx <= 12 + BELL.radius && ty <= 12 + BELL.radius) map.setTile(tx, ty, TERRAIN.water);
    killEntity(world, tc as Entity & { health: { current: number; max: number } });
    tick();
    expect(inWorld(world, v)).toBe(true);
    expect(tc.cargo?.units).toEqual([]);
  });

  it('a deleted town centre lets them out too', () => {
    const { world, tc, run, tick } = setup();
    const v = createVillager(world, { tile: { tx: 14, ty: 14 }, playerId: 1 });
    ringBell(world, tc, 1);
    run(5000);
    expect(inWorld(world, v)).toBe(false);
    killEntity(world, tc as Entity & { health: { current: number; max: number } });
    tick();
    expect(inWorld(world, v)).toBe(true);
  });
});

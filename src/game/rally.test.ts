import { describe, expect, it } from 'vitest';
import { NAVAL } from '../config/balance';
import { createBuilding } from '../ecs/archetypes/building';
import { createUnit } from '../ecs/archetypes/createUnit';
import { createResourceNode } from '../ecs/archetypes/resource';
import type { Entity } from '../ecs/components';
import { queueUnit, type TrainAccount } from '../ecs/queueUnit';
import type { SelectionSystem } from '../ecs/systems/SelectionSystem';
import { TrainingSystem } from '../ecs/systems/TrainingSystem';
import { createEcsWorld } from '../ecs/world';
import { MapData } from '../map/MapData';
import { TERRAIN } from '../map/TerrainTypes';
import { OrderIssuer } from '../scenes/game/OrderIssuer';
import { cursorContext } from '../scenes/game/CursorWiring';
import { cursorFor } from '../ui/cursor';
import { canRally, rallyTrainers, sendToRally, setRallyPoints } from './rally';

/** Land on the west (x < 15), sea on the east. */
function setup() {
  const map = new MapData(30, 30, TERRAIN.grass);
  for (let ty = 0; ty < 30; ty++) for (let tx = 15; tx < 30; tx++) map.setTile(tx, ty, TERRAIN.water);
  const world = createEcsWorld();
  const tc = createBuilding(world, { type: 'town_center', origin: { tx: 3, ty: 3 }, playerId: 1, mapData: map });
  return { map, world, tc };
}

/** Puts one finished entry at the queue's front, so the next update spawns it. */
function trainNow(trainer: Entity, unitType: NonNullable<Entity['unit']>['unitType']): void {
  trainer.trainingQueue!.entries.push({ unitType, elapsed: 1, totalTime: 1 });
}

const selectionOf = (selected: Entity[]) => ({ getAllSelected: () => selected }) as unknown as SelectionSystem;

describe('rally points (M25)', () => {
  it('only an own, finished, living trainer takes a rally point', () => {
    const { map, world, tc } = setup();
    expect(canRally(tc, 1)).toBe(true);
    expect(canRally(tc, 2)).toBe(false);
    const house = createBuilding(world, { type: 'house', origin: { tx: 10, ty: 10 }, playerId: 1, mapData: map });
    expect(canRally(house, 1)).toBe(false);
    const site = createBuilding(world, { type: 'barracks', origin: { tx: 10, ty: 20 }, playerId: 1, mapData: map, underConstruction: true });
    expect(canRally(site, 1)).toBe(false);
    const barracks = createBuilding(world, { type: 'barracks', origin: { tx: 5, ty: 20 }, playerId: 1, mapData: map });
    expect(canRally(barracks, 1)).toBe(true);
    world.addComponent(barracks, 'dying', { ttlMs: 100 });
    expect(canRally(barracks, 1)).toBe(false);
    const sword = createUnit(world, { type: 'swordsman', tile: { tx: 1, ty: 1 }, playerId: 1 });
    expect(canRally(sword, 1)).toBe(false);
  });

  it('a command off the footprint sets the point; on the footprint it clears it', () => {
    const { world, tc } = setup();
    expect(setRallyPoints(world, [tc], { tx: 9, ty: 9 }, 1)).toBe('set');
    expect(tc.rallyPoint).toEqual({ tx: 9, ty: 9 });
    expect(setRallyPoints(world, [tc], { tx: 10, ty: 8 }, 1)).toBe('set');
    expect(tc.rallyPoint).toEqual({ tx: 10, ty: 8 });
    expect(setRallyPoints(world, [tc], { tx: 4, ty: 4 }, 1)).toBe('cleared');
    expect(tc.rallyPoint).toBeUndefined();
    // Another player's trainer is left alone.
    expect(setRallyPoints(world, [tc], { tx: 9, ty: 9 }, 2)).toBeNull();
    expect(tc.rallyPoint).toBeUndefined();
    expect(rallyTrainers([tc], 1)).toEqual([tc]);
  });

  it("the right-click with only a building selected sets its rally point and plays the order's acknowledgement", () => {
    const { world, tc, map } = setup();
    const played: string[] = [];
    const issuer = new OrderIssuer(world, selectionOf([tc]), { playSFX: (k) => void played.push(k) }, { map });
    issuer.issueOrders({ tx: 12, ty: 12 });
    expect(tc.rallyPoint).toEqual({ tx: 12, ty: 12 });
    expect(played).toEqual(['unit_move']);
    issuer.issueOrders({ tx: 3, ty: 5 });
    expect(tc.rallyPoint).toBeUndefined();
    expect(played).toEqual(['unit_move', 'unit_move']);
    // An enemy's building selected: nothing.
    const enemyTc = createBuilding(world, { type: 'town_center', origin: { tx: 3, ty: 20 }, playerId: 2, mapData: map });
    new OrderIssuer(world, selectionOf([enemyTc]), { playSFX: (k) => void played.push(k) }, { map }).issueOrders({ tx: 12, ty: 12 });
    expect(enemyTc.rallyPoint).toBeUndefined();
    expect(played).toHaveLength(2);
  });

  it('a selected unit takes the order instead (the trainer beside it keeps its point)', () => {
    const { world, tc, map } = setup();
    const sword = createUnit(world, { type: 'swordsman', tile: { tx: 1, ty: 1 }, playerId: 1 });
    new OrderIssuer(world, selectionOf([tc, sword]), { playSFX: () => {} }, { map }).issueOrders({ tx: 12, ty: 12 });
    expect(sword.moveIntent?.target).toEqual({ tx: 12, ty: 12 });
    expect(tc.rallyPoint).toBeUndefined();
  });

  it('the cursor shows a move over the map for a selected trainer, not for a house', () => {
    const { world, tc, map } = setup();
    const house = createBuilding(world, { type: 'house', origin: { tx: 10, ty: 10 }, playerId: 1, mapData: map });
    const at = (selected: Entity[]) => cursorFor(cursorContext(world, map, selectionOf(selected), { tx: 8, ty: 8 }, 1));
    expect(at([tc])).toBe('move');
    expect(at([house])).toBe('default');
  });

  it('a command on one of two selected trainers clears both points; the cursor there is not a move', () => {
    const { world, tc, map } = setup();
    const barracks = createBuilding(world, { type: 'barracks', origin: { tx: 3, ty: 10 }, playerId: 1, mapData: map });
    expect(setRallyPoints(world, [tc, barracks], { tx: 9, ty: 9 }, 1)).toBe('set');
    expect(barracks.rallyPoint).toEqual({ tx: 9, ty: 9 });
    expect(setRallyPoints(world, [tc, barracks], { tx: 4, ty: 4 }, 1)).toBe('cleared');
    expect(tc.rallyPoint).toBeUndefined();
    expect(barracks.rallyPoint).toBeUndefined();
    expect(cursorFor(cursorContext(world, map, selectionOf([tc, barracks]), { tx: 4, ty: 11 }, 1))).toBe('default');
    expect(cursorFor(cursorContext(world, map, selectionOf([tc, barracks]), { tx: 9, ty: 9 }, 1))).toBe('move');
  });

  it('a unit trained with no rally point stays where it spawned', () => {
    const { map, world, tc } = setup();
    trainNow(tc, 'villager');
    new TrainingSystem(world, map).update(16);
    const v = world.entities.find((e) => e.unit?.unitType === 'villager')!;
    expect(v.moveIntent).toBeUndefined();
    expect(v.gatherIntent).toBeUndefined();
  });

  it('a trained soldier walks to the rally point', () => {
    const { map, world } = setup();
    const barracks = createBuilding(world, { type: 'barracks', origin: { tx: 5, ty: 20 }, playerId: 1, mapData: map });
    world.addComponent(barracks, 'rallyPoint', { tx: 10, ty: 25 });
    trainNow(barracks, 'swordsman');
    new TrainingSystem(world, map).update(16);
    const s = world.entities.find((e) => e.unit?.unitType === 'swordsman')!;
    expect(s.moveIntent).toEqual({ target: { tx: 10, ty: 25 } });
  });

  it('a trained villager gathers the resource under the point; a soldier just walks onto it', () => {
    const { map, world, tc } = setup();
    map.setTile(9, 9, TERRAIN.forest);
    const tree = createResourceNode(world, { tile: { tx: 9, ty: 9 }, type: 'wood' });
    world.addComponent(tc, 'rallyPoint', { tx: 9, ty: 9 });
    trainNow(tc, 'villager');
    new TrainingSystem(world, map).update(16);
    const v = world.entities.find((e) => e.unit?.unitType === 'villager')!;
    expect(v.gatherIntent).toEqual({ nodeId: tree.id });
    expect(v.moveIntent).toBeUndefined();
    const sword = createUnit(world, { type: 'swordsman', tile: { tx: 1, ty: 1 }, playerId: 1 });
    sendToRally(world, sword, { tx: 9, ty: 9 });
    expect(sword.gatherIntent).toBeUndefined();
    expect(sword.moveIntent).toEqual({ target: { tx: 9, ty: 9 } });
  });

  it('a villager gathers an own farm under the point, not an enemy farm', () => {
    const { map, world, tc } = setup();
    const own = createBuilding(world, { type: 'farm', origin: { tx: 9, ty: 9 }, playerId: 1, mapData: map });
    const enemy = createBuilding(world, { type: 'farm', origin: { tx: 9, ty: 13 }, playerId: 2, mapData: map });
    for (const farm of [own, enemy]) world.addComponent(farm, 'resourceNode', { type: 'food', amount: 100, maxAmount: 100 });
    world.addComponent(tc, 'rallyPoint', { tx: 10, ty: 10 });
    trainNow(tc, 'villager');
    const system = new TrainingSystem(world, map);
    system.update(16);
    const first = world.entities.filter((e) => e.unit?.unitType === 'villager')[0]!;
    expect(first.gatherIntent).toEqual({ nodeId: own.id });
    tc.rallyPoint = { tx: 9, ty: 13 };
    trainNow(tc, 'villager');
    system.update(16);
    const second = world.entities.filter((e) => e.unit?.unitType === 'villager')[1]!;
    expect(second.gatherIntent).toBeUndefined();
    expect(second.moveIntent).toEqual({ target: { tx: 9, ty: 13 } });
  });

  it('a trained fishing boat fishes the school under the point; a villager never does', () => {
    const { map, world } = setup();
    const dock = createBuilding(world, { type: 'dock', origin: { tx: 12, ty: 10 }, playerId: 1, mapData: map });
    map.setTile(22, 11, TERRAIN.fish);
    const fish = createResourceNode(world, { tile: { tx: 22, ty: 11 }, type: 'food', amount: NAVAL.fishAmount, sea: true });
    world.addComponent(dock, 'rallyPoint', { tx: 22, ty: 11 });
    trainNow(dock, 'fishing_boat');
    new TrainingSystem(world, map).update(16);
    const boat = world.entities.find((e) => e.unit?.unitType === 'fishing_boat')!;
    expect(boat.gatherIntent).toEqual({ nodeId: fish.id });
    const v = createUnit(world, { type: 'villager', tile: { tx: 10, ty: 10 }, playerId: 1 });
    sendToRally(world, v, { tx: 22, ty: 11 });
    expect(v.gatherIntent).toBeUndefined();
    expect(v.moveIntent).toEqual({ target: { tx: 22, ty: 11 } });
  });

  it('a trade cart only walks to the point (no route) and keeps its home', () => {
    const { map, world } = setup();
    const market = createBuilding(world, { type: 'market', origin: { tx: 5, ty: 20 }, playerId: 1, mapData: map });
    const other = createBuilding(world, { type: 'market', origin: { tx: 5, ty: 2 }, playerId: 1, mapData: map });
    world.addComponent(market, 'rallyPoint', { tx: 6, ty: 3 });
    trainNow(market, 'trade_cart');
    new TrainingSystem(world, map).update(16);
    const cart = world.entities.find((e) => e.unit?.unitType === 'trade_cart')!;
    expect(cart.moveIntent).toEqual({ target: { tx: 6, ty: 3 } });
    expect(cart.tradeRoute).toBeUndefined();
    expect(cart.tradeHome).toEqual({ buildingId: market.id });
    expect(other.id).toBeDefined();
  });

  it('queueing through the normal path still spawns at the rally (integration)', () => {
    const { map, world, tc } = setup();
    world.addComponent(tc, 'rallyPoint', { tx: 12, ty: 3 });
    let stock = { food: 500, wood: 0, gold: 0 };
    const account = {
      wallet: { get: () => stock, set: (r: typeof stock) => void (stock = r) },
      population: () => ({ current: 0, cap: 50 }),
    } as unknown as TrainAccount;
    const r = queueUnit(tc, 'villager', { age: 1, civ: 'hungarian' }, account);
    expect(r.ok).toBe(true);
    new TrainingSystem(world, map).update(tc.trainingQueue!.entries[0]!.totalTime * 1000 + 10);
    const v = world.entities.find((e) => e.unit?.unitType === 'villager')!;
    expect(v.moveIntent).toEqual({ target: { tx: 12, ty: 3 } });
  });
});

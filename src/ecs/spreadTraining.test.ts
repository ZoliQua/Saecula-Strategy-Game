import { beforeEach, describe, expect, it } from 'vitest';
import { MapData } from '../map/MapData';
import { TERRAIN } from '../map/TerrainTypes';
import { uiStore } from '../ui/store';
import { createBuilding } from './archetypes/building';
import { UNIT_SPECS } from './archetypes/unit';
import { queueUnits, spreadTrainers, spreadTraining } from './queueUnit';
import { createEcsWorld } from './world';

const OWNER = { age: 1, civ: 'hungarian' } as const;

function setup() {
  const map = new MapData(40, 40, TERRAIN.grass);
  const world = createEcsWorld();
  const make = (type: 'barracks' | 'house', tx: number, playerId = 1) =>
    createBuilding(world, { type, origin: { tx, ty: 2 }, playerId, mapData: map });
  return { world, a: make('barracks', 1), b: make('barracks', 5), c: make('barracks', 9), make };
}

const len = (e: { trainingQueue?: { entries: unknown[] } }) => e.trainingQueue?.entries.length ?? 0;

describe('spreadTraining (M34)', () => {
  beforeEach(() => {
    uiStore.setState({ resources: { food: 5000, wood: 5000, gold: 5000 }, population: { current: 0, cap: 200 } });
  });

  it('fills the shortest queue first, ties by order', () => {
    const { a, b, c } = setup();
    expect(spreadTraining([a, b, c], 'swordsman', OWNER, 1).queued).toBe(1);
    expect([len(a), len(b), len(c)]).toEqual([1, 0, 0]);
    expect(spreadTraining([a, b, c], 'swordsman', OWNER, 5).queued).toBe(5);
    expect([len(a), len(b), len(c)]).toEqual([2, 2, 2]);
  });

  it('skips researching and full trainers; full everywhere is queue-full', () => {
    const { world, a, b } = setup();
    world.addComponent(a, 'research', { techId: 'infantry_march', elapsed: 0, totalTime: 10 } as never);
    expect(spreadTraining([a, b], 'swordsman', OWNER, 3).queued).toBe(3);
    expect([len(a), len(b)]).toEqual([0, 3]);
    b.trainingQueue!.maxQueue = 3;
    const r = spreadTraining([a, b], 'swordsman', OWNER, 2);
    expect(r).toEqual({ queued: 0, reason: 'queue-full' });
  });

  it('stops on stock or population, keeping what went in', () => {
    const { a, b } = setup();
    // Stock for exactly three swordsmen: the rest is refused, what went in stays.
    const { cost } = UNIT_SPECS.swordsman;
    uiStore.setState({ resources: { food: 3 * cost.food, wood: 3 * cost.wood, gold: 3 * cost.gold } });
    expect(spreadTraining([a, b], 'swordsman', OWNER, 5)).toEqual({ queued: 3, reason: 'insufficient-resources' });
    expect([len(a), len(b)]).toEqual([2, 1]);
    uiStore.setState({ resources: { food: 5000, wood: 5000, gold: 5000 }, population: { current: 200, cap: 200 } });
    expect(spreadTraining([a, b], 'swordsman', OWNER, 5)).toEqual({ queued: 0, reason: 'pop-cap' });
    uiStore.setState({ resources: { food: 0, wood: 0, gold: 0 }, population: { current: 0, cap: 200 } });
    expect(spreadTraining([a, b], 'swordsman', OWNER, 1)).toEqual({ queued: 0, reason: 'insufficient-resources' });
  });

  it('with one trainer is queueUnits', () => {
    const one = setup().a;
    const two = setup().a;
    one.trainingQueue!.maxQueue = 2;
    two.trainingQueue!.maxQueue = 2;
    expect(spreadTraining([one], 'swordsman', OWNER, 5)).toEqual(queueUnits(two, 'swordsman', OWNER, 5));
  });
});

describe('spreadTrainers (M34)', () => {
  it('keeps own, complete, same-type trainers in selection order', () => {
    const { world, a, b, c, make } = setup();
    const house = make('house', 13);
    const enemy = make('barracks', 20, 2);
    world.addComponent(c, 'underConstruction', { elapsed: 0, totalTime: 10 } as never);
    expect(spreadTrainers([b, house, enemy, c, a], a, 1)).toEqual([b, a]);
  });

  it('is the primary alone when it is not selected', () => {
    const { a, b } = setup();
    expect(spreadTrainers([b], a, 1)).toEqual([a]);
  });
});

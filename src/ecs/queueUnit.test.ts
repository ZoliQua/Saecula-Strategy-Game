import { beforeEach, describe, expect, it } from 'vitest';
import { createPlayer } from '../game/Player';
import { MapData } from '../map/MapData';
import { TERRAIN } from '../map/TerrainTypes';
import { uiStore } from '../ui/store';
import { createBuilding } from './archetypes/building';
import { UNIT_SPECS } from './archetypes/unit';
import { cancelAllQueued, cancelQueuedUnit, queueUnit, queueUnits, type TrainAccount } from './queueUnit';
import { playerWallet } from './research';
import { createEcsWorld } from './world';

function setup() {
  const map = new MapData(20, 20, TERRAIN.grass);
  const world = createEcsWorld();
  const make = (type: 'town_center' | 'barracks' | 'stable' | 'house', tx: number) =>
    createBuilding(world, { type, origin: { tx, ty: 2 }, playerId: 2, mapData: map });
  return { world, tc: make('town_center', 1), barracks: make('barracks', 5), stable: make('stable', 9), house: make('house', 13) };
}

describe('queueUnit', () => {
  beforeEach(() => {
    uiStore.setState({ resources: { food: 500, wood: 500, gold: 500 }, population: { current: 0, cap: 50 } });
  });

  it('only accepts one of the unit type trainers', () => {
    const { tc, barracks, stable } = setup();
    expect(queueUnit(tc, 'swordsman', { age: 3, civ: 'hungarian' }).reason).toBe('wrong-trainer');
    expect(queueUnit(barracks, 'villager', { age: 3, civ: 'hungarian' }).reason).toBe('wrong-trainer');
    expect(queueUnit(barracks, 'knight', { age: 3, civ: 'hungarian' }).reason).toBe('wrong-trainer');
    expect(queueUnit(stable, 'hussar', { age: 3, civ: 'hungarian' }).ok).toBe(true);
    expect(queueUnit(barracks, 'swordsman', { age: 1, civ: 'hungarian' }).ok).toBe(true);
  });

  it('refuses buildings without a queue and collapsing trainers', () => {
    const { world, house, barracks } = setup();
    expect(queueUnit(house, 'villager', { age: 1, civ: 'hungarian' }).reason).toBe('missing-queue');
    world.addComponent(barracks, 'dying', { ttlMs: 100 });
    expect(queueUnit(barracks, 'swordsman', { age: 1, civ: 'hungarian' }).reason).toBe('missing-queue');
  });

  it('refuses units above the player age', () => {
    const { stable } = setup();
    expect(queueUnit(stable, 'hussar', { age: 1, civ: 'hungarian' }).reason).toBe('age-locked');
  });

  it('charges the given account and checks its population, not the UI store', () => {
    const { barracks } = setup();
    const player = createPlayer({ id: 2, resources: { food: 60, wood: 0, gold: 20 } });
    let pop = { current: 4, cap: 5 };
    const account: TrainAccount = { wallet: playerWallet(player), population: () => pop };
    expect(queueUnit(barracks, 'swordsman', { age: 1, civ: 'hungarian' }, account).ok).toBe(true);
    expect(player.resources).toEqual({ food: 0, wood: 0, gold: 0 });
    expect(uiStore.getState().resources.food).toBe(500);
    pop = { current: 5, cap: 5 };
    player.resources = { food: 500, wood: 500, gold: 500 };
    expect(queueUnit(barracks, 'swordsman', { age: 1, civ: 'hungarian' }, account).reason).toBe('pop-cap');
  });
});

describe('cancelQueuedUnit', () => {
  it('removes the entry and refunds its full cost into the wallet', () => {
    const trainer = { trainingQueue: { entries: [{ unitType: 'villager' as const, elapsed: 4, totalTime: 10 }], maxQueue: 5 } };
    let value = { food: 0, wood: 0, gold: 0 };
    const wallet = { get: () => value, set: (n: typeof value) => void (value = { ...n }) };
    expect(cancelQueuedUnit(trainer, 0, wallet)).toBe(true);
    expect(trainer.trainingQueue.entries).toHaveLength(0);
    expect(value).toEqual(UNIT_SPECS.villager.cost);
    expect(cancelQueuedUnit(trainer, 0, wallet)).toBe(false);
    expect(value).toEqual(UNIT_SPECS.villager.cost);
  });
});

describe('queueUnit civ roster', () => {
  const hu = { age: 2 as const, civ: 'hungarian' as const };
  const en = { age: 2 as const, civ: 'english' as const };

  beforeEach(() => {
    uiStore.setState({ resources: { food: 500, wood: 500, gold: 500 }, population: { current: 0, cap: 50 } });
  });

  it("refuses a base unit its civ replaces and accepts the civ's own", () => {
    const { stable } = setup();
    expect(queueUnit(stable, 'knight', hu)).toEqual({ ok: false, reason: 'civ-locked' });
    expect(queueUnit(stable, 'hussar', hu).ok).toBe(true);
    expect(queueUnit(stable, 'hussar', en)).toEqual({ ok: false, reason: 'civ-locked' });
    expect(queueUnit(stable, 'knight', en).ok).toBe(true);
  });
});

describe('queueUnits (M32)', () => {
  const owner = { age: 1 as const, civ: 'hungarian' as const };
  const account = (res: { food: number; wood: number; gold: number }, pop = { current: 0, cap: 50 }) => {
    const player = createPlayer({ id: 2, resources: res });
    return { player, account: { wallet: playerWallet(player), population: () => pop } as TrainAccount };
  };

  it('queues all five when they fit, charging each', () => {
    const { barracks } = setup();
    const { player, account: a } = account({ food: 1000, wood: 1000, gold: 1000 });
    expect(queueUnits(barracks, 'swordsman', owner, 5, a)).toEqual({ queued: 5 });
    expect(barracks.trainingQueue!.entries).toHaveLength(5);
    expect(player.resources.food).toBe(1000 - 5 * UNIT_SPECS.swordsman.cost.food);
  });

  it('stops at the full queue and keeps what was queued', () => {
    const { barracks } = setup();
    const { account: a } = account({ food: 1000, wood: 1000, gold: 1000 });
    queueUnits(barracks, 'swordsman', owner, 3, a);
    expect(queueUnits(barracks, 'swordsman', owner, 5, a)).toEqual({ queued: 2, reason: 'queue-full' });
    expect(barracks.trainingQueue!.entries).toHaveLength(5);
  });

  it('stops when the stock runs out', () => {
    const { barracks } = setup();
    const c = UNIT_SPECS.swordsman.cost;
    const { player, account: a } = account({ food: c.food * 2, wood: c.wood * 2, gold: c.gold * 2 });
    expect(queueUnits(barracks, 'swordsman', owner, 5, a)).toEqual({ queued: 2, reason: 'insufficient-resources' });
    expect(player.resources).toEqual({ food: 0, wood: 0, gold: 0 });
  });

  it('reports the first refusal with nothing queued (pop cap)', () => {
    const { barracks } = setup();
    const { account: a } = account({ food: 1000, wood: 1000, gold: 1000 }, { current: 5, cap: 5 });
    expect(queueUnits(barracks, 'swordsman', owner, 5, a)).toEqual({ queued: 0, reason: 'pop-cap' });
  });
});

describe('cancelAllQueued (M32)', () => {
  it('empties the queue and refunds every entry', () => {
    const trainer = {
      trainingQueue: {
        entries: [
          { unitType: 'villager' as const, elapsed: 4, totalTime: 10 },
          { unitType: 'swordsman' as const, elapsed: 0, totalTime: 10 },
        ],
        maxQueue: 5,
      },
    };
    let value = { food: 0, wood: 0, gold: 0 };
    const wallet = { get: () => value, set: (n: typeof value) => void (value = { ...n }) };
    expect(cancelAllQueued(trainer, wallet)).toBe(2);
    expect(trainer.trainingQueue.entries).toHaveLength(0);
    const v = UNIT_SPECS.villager.cost;
    const s = UNIT_SPECS.swordsman.cost;
    expect(value).toEqual({ food: v.food + s.food, wood: v.wood + s.wood, gold: v.gold + s.gold });
    expect(cancelAllQueued(trainer, wallet)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { MapData } from '../../map/MapData';
import { TERRAIN } from '../../map/TerrainTypes';
import { createBuilding } from '../archetypes/building';
import { createVillager } from '../archetypes/villager';
import { createEcsWorld, type EcsWorld } from '../world';
import type { Entity } from '../components';
import { clearUnitOrders } from '../orders';
import { ConstructionSystem } from './ConstructionSystem';
import type { SelectionSystem } from './SelectionSystem';
import { BuildPlacement, buildQueuesFull, queueSite } from '../../scenes/game/BuildPlacement';
import { WallLinePlacement } from '../../scenes/game/WallLinePlacement';
import { BUILD_QUEUE } from '../../config/constants';
import { resetUiStore, uiStore } from '../../ui/store';

function site(world: EcsWorld, map: MapData, tx: number, ty: number, type: 'house' | 'wall' = 'house', playerId = 1): Entity {
  return createBuilding(world, { type, origin: { tx, ty }, playerId, mapData: map, underConstruction: true });
}

/** Runs the system until the builder's current site is done (one big step finishes a house). */
function finish(system: ConstructionSystem, s: Entity): void {
  system.update(s.underConstruction!.totalTime * 1000 + 100);
}

describe('build queue (M28): a builder takes its next queued site', () => {
  function setup() {
    const map = new MapData(30, 30, TERRAIN.grass);
    const world = createEcsWorld();
    const a = site(world, map, 3, 3);
    const b = site(world, map, 10, 3);
    const c = site(world, map, 16, 3);
    const v = createVillager(world, { tile: { tx: 2, ty: 3 } });
    world.addComponent(v, 'buildCommand', { targetId: a.id! });
    world.addComponent(v, 'buildQueue', [b.id!, c.id!]);
    return { map, world, a, b, c, v, system: new ConstructionSystem(world, map) };
  }

  it('moves on in order and drops the queue when it empties', () => {
    const { world, system, a, b, c, v } = setup();
    finish(system, a);
    expect(a.underConstruction).toBeUndefined();
    expect(v.buildCommand).toEqual({ targetId: b.id });
    expect(v.buildQueue).toEqual([c.id]);
    // No movement system here: put the builder next to the second site.
    world.removeComponent(v, 'position');
    world.addComponent(v, 'position', { tx: 9, ty: 3 });
    v.movable!.path = [];
    finish(system, b);
    expect(b.underConstruction).toBeUndefined();
    expect(v.buildCommand).toEqual({ targetId: c.id });
    expect(v.buildQueue).toBeUndefined();
  });

  it('skips a queued site that was destroyed or finished by others, and a destroyed current site hands over too', () => {
    const { world, system, a, b, c, v } = setup();
    world.remove(b);
    world.addComponent(a, 'dying', { atMs: 0 } as never);
    system.update(16);
    expect(v.buildCommand).toEqual({ targetId: c.id });
    expect(v.buildQueue).toBeUndefined();
  });

  it('releases the builder when nothing queued is left', () => {
    const { world, system, a, b, c, v } = setup();
    world.remove(b);
    world.remove(c);
    finish(system, a);
    expect(v.buildCommand).toBeUndefined();
    expect(v.buildQueue).toBeUndefined();
  });

  it('a finished wall segment still chains to the next segment before the queue', () => {
    const map = new MapData(30, 30, TERRAIN.grass);
    const world = createEcsWorld();
    const w1 = site(world, map, 5, 5, 'wall');
    const w2 = site(world, map, 6, 5, 'wall');
    const h = site(world, map, 15, 15);
    const v = createVillager(world, { tile: { tx: 4, ty: 5 } });
    world.addComponent(v, 'buildCommand', { targetId: w1.id! });
    world.addComponent(v, 'buildQueue', [h.id!]);
    const system = new ConstructionSystem(world, map);
    finish(system, w1);
    expect(v.buildCommand).toEqual({ targetId: w2.id });
    expect(v.buildQueue).toEqual([h.id]);
  });

  it('another order and the stop clear the queue', () => {
    const { world, v } = setup();
    clearUnitOrders(world, v);
    expect(v.buildQueue).toBeUndefined();
    expect(v.buildCommand).toBeUndefined();
  });

  it('queueSite caps the queue and skips duplicates and the current site', () => {
    const { world, a, b, v } = setup();
    expect(queueSite(world, v, a.id!)).toBe(false);
    expect(queueSite(world, v, b.id!)).toBe(false);
    for (let id = 1000; v.buildQueue!.length < BUILD_QUEUE.max; id++) expect(queueSite(world, v, id)).toBe(true);
    expect(queueSite(world, v, 5000)).toBe(false);
    expect(v.buildQueue).toHaveLength(BUILD_QUEUE.max);
  });
});

describe('build queue (M28): handing over', () => {
  it('a builder mid-step starts the walk to its next site from a clean step', () => {
    const map = new MapData(30, 30, TERRAIN.grass);
    const world = createEcsWorld();
    const a = site(world, map, 3, 3);
    const b = site(world, map, 10, 3);
    const v = createVillager(world, { tile: { tx: 2, ty: 3 } });
    world.addComponent(v, 'buildCommand', { targetId: a.id! });
    world.addComponent(v, 'buildQueue', [b.id!]);
    v.movable!.progress = 0.6;
    world.remove(a);
    new ConstructionSystem(world, map).update(16);
    expect(v.buildCommand).toEqual({ targetId: b.id });
    expect(v.movable!.progress).toBe(0);
  });
});

describe('Shift placement (M28)', () => {
  function setup() {
    resetUiStore();
    uiStore.getState().setResources({ food: 5000, wood: 5000, gold: 5000 });
    const map = new MapData(40, 40, TERRAIN.grass);
    const world = createEcsWorld();
    const busy = createVillager(world, { tile: { tx: 2, ty: 2 } });
    const idle = createVillager(world, { tile: { tx: 3, ty: 2 } });
    const first = site(world, map, 20, 20);
    world.addComponent(busy, 'buildCommand', { targetId: first.id! });
    world.addComponent(idle, 'gatherIntent', { nodeId: 99 });
    const selected = [busy, idle];
    const selection = { getSelected: () => selected[0], getAllSelected: () => selected } as unknown as SelectionSystem;
    const placement = new BuildPlacement({} as Phaser.Scene, world, map, selection, () => null, () => 1, 1, 'hungarian');
    const houses = () => world.entities.filter((e) => e.building?.type === 'house' && e !== first);
    return { world, busy, idle, first, placement, houses };
  }

  it('keeps the build tool; a builder queues the site, an idle villager starts on it', () => {
    const { busy, idle, first, placement, houses } = setup();
    uiStore.getState().setPlacementBuilding('house');
    expect(placement.tryPlaceBuilding({ tx: 8, ty: 8 }, 'house', true)).toBe(true);
    expect(placement.tryPlaceBuilding({ tx: 12, ty: 8 }, 'house', true)).toBe(true);
    expect(uiStore.getState().placementBuilding).toBe('house');
    const [h1, h2] = houses();
    expect(busy.buildCommand).toEqual({ targetId: first.id });
    expect(busy.buildQueue).toEqual([h1!.id, h2!.id]);
    expect(idle.gatherIntent).toBeUndefined();
    expect(idle.buildCommand).toEqual({ targetId: h1!.id });
    expect(idle.buildQueue).toEqual([h2!.id]);
  });

  it('a placement without Shift leaves the tool and gives every villager the new site, as before', () => {
    const { busy, placement, houses } = setup();
    uiStore.getState().setPlacementBuilding('house');
    placement.tryPlaceBuilding({ tx: 8, ty: 8 }, 'house');
    expect(uiStore.getState().placementBuilding).toBeNull();
    expect(busy.buildCommand).toEqual({ targetId: houses()[0]!.id });
    expect(busy.buildQueue).toBeUndefined();
  });

  it('dragging a wall line is a new order: it drops the build queue', () => {
    const { world, busy, placement } = setup();
    placement.tryPlaceBuilding({ tx: 8, ty: 8 }, 'house', true);
    expect(busy.buildQueue).toHaveLength(1);
    const map = new MapData(40, 40, TERRAIN.grass);
    const selection = { getSelected: () => busy, getAllSelected: () => [busy] } as unknown as SelectionSystem;
    const walls = new WallLinePlacement({} as Phaser.Scene, world, map, selection, 1, () => 1, 'hungarian');
    walls.begin({ tx: 30, ty: 30 });
    expect(walls.commit({ tx: 33, ty: 30 })).toBe(4);
    expect(busy.buildCommand).toBeDefined();
    expect(busy.buildQueue).toBeUndefined();
  });

  it('with too little left no site is laid and the tool stays', () => {
    const { placement, houses } = setup();
    uiStore.getState().setPlacementBuilding('house');
    uiStore.getState().setResources({ food: 0, wood: 0, gold: 0 });
    expect(placement.tryPlaceBuilding({ tx: 8, ty: 8 }, 'house', true)).toBe(false);
    expect(houses()).toHaveLength(0);
    expect(uiStore.getState().placementBuilding).toBe('house');
  });

  it('refuses, and charges nothing, when every selected builder is busy with a full queue', () => {
    const { world, busy, idle, placement, houses } = setup();
    world.removeComponent(idle, 'gatherIntent');
    for (const v of [busy, idle]) {
      if (!v.buildCommand) world.addComponent(v, 'buildCommand', { targetId: 4000 });
      world.addComponent(v, 'buildQueue', Array.from({ length: BUILD_QUEUE.max }, (_, i) => 1000 + i));
    }
    uiStore.getState().setPlacementBuilding('house');
    const before = { ...uiStore.getState().resources };
    expect(placement.tryPlaceBuilding({ tx: 8, ty: 8 }, 'house', true)).toBe(false);
    expect(houses()).toHaveLength(0);
    expect(uiStore.getState().resources).toEqual(before);
    expect(uiStore.getState().placementBuilding).toBe('house');
  });

  it('buildQueuesFull: one builder with room is enough, and no builders at all is not full', () => {
    const { world, busy, idle } = setup();
    world.addComponent(busy, 'buildQueue', Array.from({ length: BUILD_QUEUE.max }, (_, i) => 1000 + i));
    expect(buildQueuesFull([busy], 1)).toBe(true);
    expect(buildQueuesFull([busy, idle], 1)).toBe(false);
    expect(buildQueuesFull([], 1)).toBe(false);
  });
});

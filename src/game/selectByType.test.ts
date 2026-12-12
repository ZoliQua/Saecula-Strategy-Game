import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { createBuilding } from '../ecs/archetypes/building';
import { createUnit } from '../ecs/archetypes/createUnit';
import { createVillager } from '../ecs/archetypes/villager';
import { SelectionSystem } from '../ecs/systems/SelectionSystem';
import { createEcsWorld } from '../ecs/world';
import { MapData } from '../map/MapData';
import { SELECTION } from '../config/constants';
import { DoubleClick, sameTypeInView } from './selectByType';

// Phaser needs a browser; selecting touches no Phaser object.
vi.mock('phaser', () => ({ default: {} }));

/** A view over tiles 0–20 (screen x −640…640, y 0…640). */
const VIEW = { x: -700, y: -10, width: 1400, height: 700 };

function setup() {
  const map = new MapData(60, 60);
  const world = createEcsWorld();
  const s1 = createUnit(world, { type: 'swordsman', tile: { tx: 5, ty: 5 }, playerId: 1 });
  const s2 = createUnit(world, { type: 'swordsman', tile: { tx: 8, ty: 6 }, playerId: 1 });
  const far = createUnit(world, { type: 'swordsman', tile: { tx: 50, ty: 50 }, playerId: 1 });
  const archer = createUnit(world, { type: 'archer', tile: { tx: 6, ty: 5 }, playerId: 1 });
  const foe = createUnit(world, { type: 'swordsman', tile: { tx: 7, ty: 7 }, playerId: 2 });
  const v = createVillager(world, { tile: { tx: 4, ty: 4 } });
  const h1 = createBuilding(world, { type: 'house', origin: { tx: 10, ty: 2 }, playerId: 1, mapData: map });
  const h2 = createBuilding(world, { type: 'house', origin: { tx: 2, ty: 10 }, playerId: 1, mapData: map });
  const barracks = createBuilding(world, { type: 'barracks', origin: { tx: 12, ty: 12 }, playerId: 1, mapData: map });
  return { world, s1, s2, far, archer, foe, v, h1, h2, barracks };
}

describe('select by type (M28)', () => {
  it('picks every own unit of the type on screen, not other types, foes or units off screen', () => {
    const { world, s1, s2 } = setup();
    expect(sameTypeInView(world, s1, VIEW, 1)).toEqual([s1, s2]);
  });

  it('buildings go by building type', () => {
    const { world, h1, h2 } = setup();
    expect(sameTypeInView(world, h1, VIEW, 1)).toEqual([h1, h2]);
  });

  it("another player's entity picks nothing; the dying are left out", () => {
    const { world, s1, s2, foe } = setup();
    expect(sameTypeInView(world, foe, VIEW, 1)).toEqual([]);
    world.addComponent(s2, 'dying', { ttlMs: 500 });
    expect(sameTypeInView(world, s1, VIEW, 1)).toEqual([s1]);
  });

  it('SelectionSystem selects them, and with a kept selection adds to it', () => {
    const { world, s1, s2, archer, v } = setup();
    const sel = new SelectionSystem({} as Phaser.Scene, world);
    expect(sel.selectSameTypeInView(s1, VIEW, 1)).toBe(2);
    expect(sel.getAllSelected()).toEqual([s1, s2]);
    expect(sel.selectSameTypeInView(archer, VIEW, 1, [v])).toBe(2);
    expect(new Set(sel.getAllSelected())).toEqual(new Set([v, archer]));
  });

  it("on another player's entity the selection stays as it was", () => {
    const { world, s1, foe } = setup();
    const sel = new SelectionSystem({} as Phaser.Scene, world);
    sel.selectAtTile(5, 5);
    expect(sel.selectSameTypeInView(foe, VIEW, 1)).toBe(0);
    expect(sel.getAllSelected()).toEqual([s1]);
  });
});

describe('DoubleClick (M28)', () => {
  it('two clicks on the same entity in time are a double and hand back the selection before the first', () => {
    const { s1, v } = setup();
    const d = new DoubleClick();
    expect(d.click(s1, 1000, [v])).toBeNull();
    expect(d.click(s1, 1000 + SELECTION.doubleClickMs, [s1])).toEqual([v]);
    // A quick third click is a double again, with the selection from before the first click.
    expect(d.click(s1, 1100 + SELECTION.doubleClickMs, [s1])).toEqual([v]);
    // After a pause it starts over.
    expect(d.click(s1, 1200 + 3 * SELECTION.doubleClickMs, [s1])).toBeNull();
  });

  it('a slow second click, another entity, empty ground or a reset between is no double', () => {
    const { s1, s2 } = setup();
    const d = new DoubleClick();
    d.click(s1, 0, []);
    expect(d.click(s1, SELECTION.doubleClickMs + 1, [])).toBeNull();
    d.click(s1, 5000, []);
    expect(d.click(s2, 5010, [])).toBeNull();
    d.click(s1, 9000, []);
    d.click(null, 9010, []);
    expect(d.click(s1, 9020, [])).toBeNull();
    d.click(s1, 12000, []);
    d.reset();
    expect(d.click(s1, 12010, [])).toBeNull();
  });
});

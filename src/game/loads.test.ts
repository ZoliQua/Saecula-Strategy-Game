import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOADS } from '../config/visualCarry';
import {
  LOAD_FRAMES,
  foodSourceOf,
  loadFrame,
  loadKindOf,
  loadPlace,
  loadSize,
  showsLoad,
  type LoadKind,
  type LoadSize,
  type LoadView,
} from './loads';

describe('loadKindOf', () => {
  it('maps a villager load to its look', () => {
    expect(loadKindOf('villager', 'wood', 'farm')).toBe('wood');
    expect(loadKindOf('villager', 'gold', 'berries')).toBe('gold');
    expect(loadKindOf('villager', 'food', 'farm')).toBe('grain');
    expect(loadKindOf('villager', 'food', 'berries')).toBe('berries');
  });
  it('gives the fishing boat fish', () => {
    expect(loadKindOf('fishing_boat', 'food', 'berries')).toBe('fish');
  });
  it('shows nothing otherwise', () => {
    expect(loadKindOf('villager', null, 'farm')).toBeNull();
    expect(loadKindOf('swordsman', 'wood', 'farm')).toBeNull();
    expect(loadKindOf('trade_cart', 'gold', 'farm')).toBeNull();
    expect(loadKindOf('fishing_boat', 'wood', 'farm')).toBeNull();
  });
});

describe('loadSize', () => {
  it('is small up to half a load, big above', () => {
    expect(loadSize(0, 10)).toBeNull();
    expect(loadSize(5, 10)).toBe('small');
    expect(loadSize(5.01, 10)).toBe('big');
    expect(loadSize(10, 10)).toBe('big');
    expect(loadSize(3, 0)).toBe('big');
  });
});

describe('showsLoad', () => {
  it('villager only walking or idle', () => {
    expect(showsLoad('villager', 'walk')).toBe(true);
    expect(showsLoad('villager', 'idle')).toBe(true);
    expect(showsLoad('villager', 'work')).toBe(false);
    expect(showsLoad('villager', 'attack')).toBe(false);
    expect(showsLoad('villager', 'death')).toBe(false);
  });
  it('fishing boat except when sinking', () => {
    expect(showsLoad('fishing_boat', 'work')).toBe(true);
    expect(showsLoad('fishing_boat', 'walk')).toBe(true);
    expect(showsLoad('fishing_boat', 'death')).toBe(false);
  });
  it('no other unit', () => {
    expect(showsLoad('swordsman', 'walk')).toBe(false);
  });
});

describe('foodSourceOf', () => {
  it('a known node wins, else the last look, else berries', () => {
    expect(foodSourceOf(true, 'berries')).toBe('farm');
    expect(foodSourceOf(false, 'farm')).toBe('berries');
    expect(foodSourceOf(undefined, 'farm')).toBe('farm');
    expect(foodSourceOf(undefined, undefined)).toBe('berries');
  });
});

describe('loadPlace', () => {
  it('flip mirrors dx and rotation, keeps dy', () => {
    const a = loadPlace('villager', 1, false, 'walk', 1);
    const b = loadPlace('villager', 1, true, 'walk', 1);
    expect(b.dx).toBe(-a.dx);
    expect(b.dy).toBe(a.dy);
    expect(b.rotation).toBeCloseTo(-a.rotation, 12);
    expect(a.rotation).not.toBe(0);
    expect(b.flip).toBe(true);
    expect(a.flip).toBe(false);
  });
  it('walking bobs the load up', () => {
    const idle = loadPlace('villager', 0, false, 'idle', 0);
    const walk = loadPlace('villager', 0, false, 'walk', 2);
    expect(walk.dy).toBeCloseTo(idle.dy - (LOADS.walkBobPx[2] ?? 0), 12);
    expect(idle.rotation).toBe(0);
  });
  it('uses the slot entry and clamps an unknown slot to 0', () => {
    const e = LOADS.villager[3];
    const p = loadPlace('villager', 3, false, 'idle', 0);
    expect(p).toMatchObject({ dx: e?.dx, dy: e?.dy, behind: e?.behind, view: e?.view });
    expect(loadPlace('villager', 9, false, 'idle', 0)).toEqual(loadPlace('villager', 0, false, 'idle', 0));
  });
  it('boat loads lie on deck, across, without bob or tilt', () => {
    const p = loadPlace('fishing_boat', 1, false, 'walk', 2);
    const e = LOADS.boat[1];
    expect(p).toEqual({ dx: e?.dx, dy: e?.dy, behind: false, view: 'across', flip: false, rotation: 0 });
    expect(loadPlace('fishing_boat', 1, true, 'walk', 2).dx).toBe(-(e?.dx ?? 0));
  });
});

describe('loadFrame', () => {
  it('is a bijection onto 0..LOAD_FRAMES-1', () => {
    const seen = new Set<number>();
    const kinds: LoadKind[] = ['wood', 'gold', 'berries', 'grain', 'fish'];
    const sizes: LoadSize[] = ['small', 'big'];
    const views: LoadView[] = ['across', 'along'];
    for (const k of kinds) for (const s of sizes) for (const v of views) seen.add(loadFrame(k, s, v));
    expect(LOAD_FRAMES).toBe(20);
    expect(seen.size).toBe(LOAD_FRAMES);
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(LOAD_FRAMES - 1);
  });
});

it('loads.ts has no phaser and no Math.random', () => {
  const src = readFileSync(new URL('./loads.ts', import.meta.url), 'utf8');
  expect(src).not.toMatch(/phaser/i);
  expect(src).not.toContain('Math.random');
});

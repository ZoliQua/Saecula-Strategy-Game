import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../config/visualTracks';
import type { UnitType } from '../types';
import {
  advanceTrail, dustLook, groundCover, newCursor, pressureFade, printsOn, raisesDust, screenDir,
  sideOffset, trackAlpha, trailKindOf, wakeAlpha, wakeScale, type Mark,
} from './tracks';
import type { Weather, WeatherState } from './weather';

const ws = (current: Weather, previous: Weather = current, fade = 1): WeatherState => ({
  current, previous, fade,
});
const T = (s: string) => s as UnitType;

describe('trailKindOf / raisesDust / wakeScale', () => {
  it('classifies units', () => {
    for (const t of ['galley', 'frigate', 'fishing_boat', 'trade_ship']) expect(trailKindOf(T(t))).toBe('wake');
    for (const t of ['trade_cart', 'cannon']) expect(trailKindOf(T(t))).toBe('wheel');
    for (const t of ['knight', 'hussar', 'winged_hussar', 'king']) expect(trailKindOf(T(t))).toBe('hoof');
    for (const t of ['villager', 'monk', 'swordsman']) expect(trailKindOf(T(t))).toBe('foot');
  });
  it('dust only for mounted and carts', () => {
    for (const t of ['knight', 'scout', 'king', 'trade_cart']) expect(raisesDust(T(t))).toBe(true);
    for (const t of ['cannon', 'swordsman', 'villager', 'galley']) expect(raisesDust(T(t))).toBe(false);
  });
  it('scales wakes by ship size', () => {
    expect(wakeScale(T('fishing_boat'))).toBeLessThan(wakeScale(T('galley')));
    expect(wakeScale(T('galley'))).toBeLessThan(wakeScale(T('frigate')));
  });
});

describe('groundCover', () => {
  it('follows snow and dominant weather', () => {
    expect(groundCover(0.35, ws('clear'))).toBe('snow');
    expect(groundCover(0.34, ws('clear'))).toBe('dry');
    for (const w of ['rain', 'storm', 'snow'] as Weather[]) expect(groundCover(0.34, ws(w))).toBe('wet');
    expect(groundCover(0.34, ws('clear', 'rain', 0.6))).toBe('dry');
    expect(groundCover(0.34, ws('fog'))).toBe('dry');
    expect(groundCover(1, ws('storm'))).toBe('snow');
  });
  it('maps cover to looks', () => {
    expect(dustLook('dry')).toBe('dust');
    expect(dustLook('wet')).toBeNull();
    expect(dustLook('snow')).toBe('snow');
    expect(printsOn('snow')).toBe(true);
    expect(printsOn('wet')).toBe(false);
    expect(printsOn('dry')).toBe(false);
  });
});

describe('advanceTrail', () => {
  it('seeds on the first call', () => {
    const c = newCursor();
    const out: Mark[] = [];
    advanceTrail(c, 3, 3, 0.25, out);
    expect(out).toHaveLength(0);
  });
  it('marks every spacing along the segment, alternating', () => {
    const c = newCursor();
    const out: Mark[] = [];
    advanceTrail(c, 0, 0, 0.25, out);
    for (let i = 1; i <= 10; i++) advanceTrail(c, i / 10, 0, 0.25, out);
    expect(out).toHaveLength(4);
    out.forEach((m, i) => {
      expect(m.ty).toBeCloseTo(0);
      expect(m.tx).toBeCloseTo(0.25 * (i + 1));
      expect(m.side).toBe(i % 2 === 0 ? 1 : -1);
    });
  });
  it('no movement gives no marks; a jump reseeds', () => {
    const c = newCursor();
    const out: Mark[] = [];
    advanceTrail(c, 0, 0, 0.25, out);
    advanceTrail(c, 0, 0, 0.25, out);
    advanceTrail(c, 3, 0, 0.25, out);
    expect(out).toHaveLength(0);
    advanceTrail(c, 4, 0, 0.25, out);
    expect(out).toHaveLength(4);
    expect(out[0]!.tx).toBeCloseTo(3.25);
  });
  it('a zero, negative or non-finite spacing gives no marks (and no endless loop)', () => {
    for (const spacing of [0, -0.25, NaN, Infinity]) {
      const c = newCursor();
      const out: Mark[] = [];
      advanceTrail(c, 0, 0, spacing, out);
      advanceTrail(c, 1, 0, spacing, out);
      expect(out).toHaveLength(0);
    }
  });
  it('a NaN position gives no marks, reseeds, and the trail recovers', () => {
    const c = newCursor();
    const out: Mark[] = [];
    advanceTrail(c, 0, 0, 0.25, out);
    advanceTrail(c, NaN, 0, 0.25, out);
    expect(out).toHaveLength(0);
    advanceTrail(c, 2, 0, 0.25, out); // reseeds from NaN
    expect(out).toHaveLength(0);
    expect(c.carry).toBe(0);
    advanceTrail(c, 3, 0, 0.25, out);
    expect(out).toHaveLength(4);
    expect(out[0]!.tx).toBeCloseTo(2.25);
  });
});

describe('pressureFade', () => {
  it('1 until pressureFrom × max, then linear to 0 at the cap', () => {
    const max = 100;
    const from = TRACKS.pressureFrom * max;
    expect(pressureFade(1, max)).toBe(1);
    expect(pressureFade(from, max)).toBe(1);
    expect(pressureFade((from + max) / 2, max)).toBeCloseTo(0.5);
    expect(pressureFade(max, max)).toBe(0);
    expect(pressureFade(max + 5, max)).toBe(0);
  });
});

describe('trackAlpha / wakeAlpha', () => {
  const life = 1000;
  const from = TRACKS.fadeFrom * life;
  it('holds, fades, ends', () => {
    expect(trackAlpha(0, life, 0.5)).toBe(0.5);
    expect(trackAlpha(from, life, 0.5)).toBe(0.5);
    expect(trackAlpha((from + life) / 2, life, 0.5)).toBeCloseTo(0.25);
    expect(trackAlpha(life, life, 0.5)).toBe(0);
    expect(trackAlpha(life + 50, life, 0.5)).toBe(0);
    expect(trackAlpha(700, life, 0.5)).toBe(trackAlpha(700, life, 0.5));
  });
  it('wake alpha follows speed', () => {
    expect(wakeAlpha(0)).toBe(TRACKS.wake.minAlpha);
    expect(wakeAlpha(TRACKS.wake.refSpeed)).toBe(1);
    expect(wakeAlpha(5)).toBe(1);
  });
});

describe('screenDir / sideOffset', () => {
  it('is unit length, right-down for +tx', () => {
    const d = screenDir(1, 0);
    expect(d.x).toBeGreaterThan(0);
    expect(d.y).toBeGreaterThan(0);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(screenDir(0, 0)).toEqual({ x: 0, y: 1 });
  });
  it('side offset is perpendicular (before flattening)', () => {
    const d = screenDir(1, 0);
    const o = sideOffset(d, 4, 1);
    expect(o.x * d.x + o.y * 2 * d.y).toBeCloseTo(0);
    const n = sideOffset(d, 4, -1);
    expect(n.x).toBeCloseTo(-o.x);
  });
});

describe('source', () => {
  it('has no phaser and no Math.random', () => {
    const src = readFileSync(new URL('./tracks.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/phaser/i);
    expect(src).not.toContain('Math.random');
  });
});

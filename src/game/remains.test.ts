import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REMAINS } from '../config/visualCarry';
import { PAINTED_HEADINGS, frameIndex, unitSheetLayout } from '../iso/art/units/layout';
import { RemainsBook, darken, isLastDeathFrame, remainsAlpha, remainsEligible } from './remains';

describe('remainsEligible', () => {
  it('land units leave remains, ships and the king do not', () => {
    for (const t of ['villager', 'knight', 'winged_hussar', 'cannon', 'monk'] as const) expect(remainsEligible(t)).toBe(true);
    for (const t of ['galley', 'fishing_boat', 'transport', 'king'] as const) expect(remainsEligible(t)).toBe(false);
  });
});

describe('isLastDeathFrame', () => {
  it('only the last death frame of any slot', () => {
    const layout = unitSheetLayout('swordsman');
    for (let s = 0; s < PAINTED_HEADINGS.length; s++) {
      expect(isLastDeathFrame('swordsman', frameIndex(layout, s, 'death', 3))).toBe(true);
      expect(isLastDeathFrame('swordsman', frameIndex(layout, s, 'death', 2))).toBe(false);
      expect(isLastDeathFrame('swordsman', frameIndex(layout, s, 'idle', 0))).toBe(false);
    }
  });
});

describe('remainsAlpha', () => {
  it('holds, then fades linearly', () => {
    expect(remainsAlpha(0, 100)).toBe(1);
    expect(remainsAlpha(100, 100)).toBe(1);
    expect(remainsAlpha(100 + REMAINS.fadeMs / 2, 100)).toBeCloseTo(0.5, 12);
    expect(remainsAlpha(100 + REMAINS.fadeMs, 100)).toBe(0);
    expect(remainsAlpha(100 + REMAINS.fadeMs * 3, 100)).toBe(0);
  });
});

it('darken scales every channel', () => {
  expect(darken(0xffffff, 0.5)).toBe(0x808080);
  expect(darken(0x102030, 1)).toBe(0x102030);
  expect(darken(0xff8000, 0)).toBe(0);
});

describe('RemainsBook', () => {
  it('an item lives lifeMs + fadeMs, then sweep returns it', () => {
    const b = new RemainsBook<string>();
    b.add('a', 1000);
    expect(b.sweep(1000 + REMAINS.lifeMs + REMAINS.fadeMs - 1)).toEqual([]);
    expect(b.size).toBe(1);
    expect(b.sweep(1000 + REMAINS.lifeMs + REMAINS.fadeMs)).toEqual(['a']);
    expect(b.size).toBe(0);
  });
  it('past max, the oldest solid entry starts fading now', () => {
    const b = new RemainsBook<number>();
    for (let i = 0; i <= REMAINS.max; i++) b.add(i, 50);
    expect(b.solid).toBe(REMAINS.max);
    const alphas = new Map<number, number>();
    b.forEach(50 + REMAINS.fadeMs / 2, (item, a) => alphas.set(item, a));
    expect(alphas.get(0)).toBeCloseTo(0.5, 12);
    expect(alphas.get(1)).toBe(1);
  });
  it('forced fades run oldest first', () => {
    const b = new RemainsBook<number>();
    for (let i = 0; i < REMAINS.max + 3; i++) b.add(i, 10);
    const fading: number[] = [];
    b.forEach(10 + 1, (item, a) => {
      if (a < 1) fading.push(item);
    });
    expect(fading).toEqual([0, 1, 2]);
  });
  it('a big battle keeps size ≤ hardMax and drops the oldest', () => {
    const b = new RemainsBook<number>();
    const dropped: number[] = [];
    for (let i = 0; i < 200; i++) dropped.push(...b.add(i, 5));
    expect(b.size).toBeLessThanOrEqual(REMAINS.hardMax);
    expect(b.solid).toBeLessThanOrEqual(REMAINS.max);
    expect(dropped).toEqual(Array.from({ length: 200 - REMAINS.hardMax }, (_, i) => i));
  });
  it('forEach at an unchanged time gives the same alphas (pause)', () => {
    const b = new RemainsBook<number>();
    b.add(1, 0);
    b.add(2, 10);
    const t = REMAINS.lifeMs + 1000;
    const run = () => {
      const out: number[] = [];
      b.forEach(t, (_, a) => out.push(a));
      return out;
    };
    expect(run()).toEqual(run());
  });
  it('drop returns only the matching items; clear empties', () => {
    const b = new RemainsBook<number>();
    for (let i = 0; i < 6; i++) b.add(i, 0);
    expect(b.drop((x) => x % 2 === 0)).toEqual([0, 2, 4]);
    expect(b.size).toBe(3);
    expect(b.clear()).toEqual([1, 3, 5]);
    expect(b.size).toBe(0);
    expect(b.solid).toBe(0);
  });
});

it('remains.ts has no phaser and no Math.random', () => {
  const src = readFileSync(new URL('./remains.ts', import.meta.url), 'utf8');
  expect(src).not.toMatch(/phaser/i);
  expect(src).not.toContain('Math.random');
});

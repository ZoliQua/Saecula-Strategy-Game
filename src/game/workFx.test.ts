import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WORK_FX } from '../config/visualTracks';
import { animPhase, unitAnimState, WORK_FRAME_MS } from '../ecs/systems/unitAnim';
import type { Entity } from '../ecs/components';
import { ANIM_FRAMES } from '../iso/art/units/layout';
import { strikesBetween, WorkGate, workLookOf } from './workFx';

describe('workLookOf', () => {
  it('maps villager work to looks', () => {
    expect(workLookOf('villager', { type: 'wood' })).toBe('wood');
    expect(workLookOf('villager', { type: 'gold' })).toBe('stone');
    expect(workLookOf('villager', { type: 'food', farm: true })).toBe('chaff');
    expect(workLookOf('villager', { type: 'food' })).toBe('leaf');
    expect(workLookOf('fishing_boat', { type: 'food', sea: true })).toBe('splash');
  });
  it('rejects mismatches', () => {
    expect(workLookOf('villager', { type: 'food', sea: true })).toBeNull();
    expect(workLookOf('fishing_boat', { type: 'food' })).toBeNull();
    expect(workLookOf('swordsman', { type: 'wood' })).toBeNull();
  });
});

describe('strikesBetween', () => {
  const cycle = WORK_FRAME_MS * ANIM_FRAMES.work;
  it('counts 10 strikes per 6000 ms for any phase', () => {
    for (const ph of [0, 1, 123, 599, 4000, 9999]) expect(strikesBetween(0, 6000, ph)).toBe(10);
  });
  it('catches a single strike once', () => {
    const ph = 250;
    const at = WORK_FX.strikeFrame * WORK_FRAME_MS - ph + cycle; // a strike moment
    expect(strikesBetween(at - 1, at, ph)).toBe(1);
    expect(strikesBetween(at, at + 1, ph)).toBe(0);
  });
  it('is 0 for reversed, empty or NaN windows', () => {
    expect(strikesBetween(100, 50, 0)).toBe(0);
    expect(strikesBetween(100, 100, 0)).toBe(0);
    expect(strikesBetween(NaN, 100, 0)).toBe(0);
    expect(strikesBetween(0, Infinity, 0)).toBe(0);
  });
  it('matches the start of frame 2 of the drawn swing', () => {
    const e: Entity = {
      id: 7,
      unit: { unitType: 'villager' },
      movable: { speed: 1, path: [], progress: 0, facing: 'E' },
      gatherer: { targetNodeId: 1, carrying: 0, capacity: 10 },
    } as unknown as Entity;
    const ph = animPhase(e.id);
    const t = WORK_FX.strikeFrame * WORK_FRAME_MS - (ph % cycle) + 5 * cycle;
    expect(strikesBetween(t - 1, t, ph)).toBe(1);
    expect(unitAnimState(e, t).i).toBe(WORK_FX.strikeFrame);
    expect(unitAnimState(e, t - 1).i).toBe(WORK_FX.strikeFrame - 1);
  });
});

describe('WorkGate', () => {
  it('limits per key and per frame', () => {
    const g = new WorkGate(1200, 6);
    const k = {};
    g.beginFrame();
    expect(g.allow(k, 0)).toBe(true);
    expect(g.allow(k, 500)).toBe(false);
    expect(g.allow(k, 1200)).toBe(true);
    g.forget(k);
    expect(g.allow(k, 1300)).toBe(true);
  });
  it('caps bursts per frame', () => {
    const g = new WorkGate(1200, 6);
    const keys = Array.from({ length: 7 }, () => ({}));
    g.beginFrame();
    expect(keys.slice(0, 6).every((k) => g.allow(k, 0))).toBe(true);
    expect(g.allow(keys[6]!, 0)).toBe(false);
    g.beginFrame();
    expect(g.allow(keys[6]!, 0)).toBe(true);
  });
});

describe('source', () => {
  it('is pure', () => {
    const src = readFileSync(new URL('./workFx.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/phaser/i);
    expect(src).not.toContain('Math.random');
  });
});

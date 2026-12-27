import { describe, expect, it } from 'vitest';
import { SEASONS } from '../config/visual';
import { SEASON_ORDER, SEASON_SETTINGS, seasonAt } from './seasons';

const L = SEASONS.lengthMs;

describe('seasonAt', () => {
  it('lists the settings in order', () => {
    expect(SEASON_SETTINGS).toEqual(['cycle', 'spring', 'summer', 'autumn', 'winter']);
    expect(SEASON_ORDER).toEqual(['spring', 'summer', 'autumn', 'winter']);
  });
  it('starts in spring with no blend', () => {
    const s = seasonAt(0, 'cycle');
    expect(s).toMatchObject({ current: 'spring', next: 'summer', blend: 0, remainingMs: L });
  });
  it('steps to summer at the boundary and wraps after a year', () => {
    expect(seasonAt(L, 'cycle')).toMatchObject({ current: 'summer', blend: 0 });
    expect(seasonAt(4 * L, 'cycle')).toMatchObject({ current: 'spring', blend: 0 });
    expect(seasonAt(3 * L, 'cycle').next).toBe('spring');
  });
  it('is half blended at the middle of the blend window', () => {
    const s = seasonAt(L - SEASONS.blendMs / 2, 'cycle');
    expect(s.current).toBe('spring');
    expect(s.blend).toBeCloseTo(0.5, 10);
  });
  it('has no blend before the window and a near-full blend at its end', () => {
    expect(seasonAt(L - SEASONS.blendMs, 'cycle').blend).toBe(0);
    expect(seasonAt(L - 1, 'cycle').blend).toBeGreaterThan(0.99);
  });
  it('is monotonic within the window', () => {
    let last = 0;
    for (let t = L - SEASONS.blendMs; t < L; t += 1000) {
      const b = seasonAt(t, 'cycle').blend;
      expect(b).toBeGreaterThanOrEqual(last);
      last = b;
    }
  });
  it('holds a fixed season forever', () => {
    for (const ms of [0, 12345, 10 * L]) {
      const s = seasonAt(ms, 'winter');
      expect(s).toEqual({ current: 'winter', next: 'winter', blend: 0, remainingMs: Infinity });
    }
  });
  it('clamps negative time', () => {
    expect(seasonAt(-5000, 'cycle')).toEqual(seasonAt(0, 'cycle'));
  });
  it('treats non-finite time as 0', () => {
    for (const ms of [NaN, Infinity, -Infinity]) expect(seasonAt(ms, 'cycle')).toEqual(seasonAt(0, 'cycle'));
  });
});

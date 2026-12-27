import { describe, expect, it } from 'vitest';
import { SEASON_GRADE, SEASONS } from '../config/visual';
import { isIdentityGrade, seasonGrade, type SeasonGrade } from './seasonGrade';
import { SEASON_ORDER, seasonAt, type SeasonState } from './seasons';

const KEYS: (keyof SeasonGrade)[] = ['greenToAutumn', 'greenBoost', 'snow', 'bare', 'waterCold'];
const fixed = (s: SeasonState['current']): SeasonState => ({ current: s, next: s, blend: 0, remainingMs: Infinity });

describe('seasonGrade', () => {
  it('summer is the identity', () => {
    const g = seasonGrade(fixed('summer'));
    expect(g).toEqual({ greenToAutumn: 0, greenBoost: 0, snow: 0, bare: 0, waterCold: 0 });
    expect(isIdentityGrade(g)).toBe(true);
  });

  it('carries the season targets', () => {
    expect(seasonGrade(fixed('winter'))).toMatchObject({ snow: 1, bare: 0.7, waterCold: 1 });
    expect(seasonGrade(fixed('autumn'))).toMatchObject({ greenToAutumn: 1, bare: 0.25 });
    expect(seasonGrade(fixed('spring'))).toMatchObject({ greenBoost: 1 });
    for (const s of ['spring', 'autumn', 'winter'] as const) expect(isIdentityGrade(seasonGrade(fixed(s)))).toBe(false);
  });

  it('keeps every value in 0..1', () => {
    for (const s of SEASON_ORDER) for (const k of KEYS) {
      expect(SEASON_GRADE[s][k]).toBeGreaterThanOrEqual(0);
      expect(SEASON_GRADE[s][k]).toBeLessThanOrEqual(1);
    }
  });

  it('halfway from autumn to winter is the average', () => {
    const g = seasonGrade({ current: 'autumn', next: 'winter', blend: 0.5, remainingMs: 1 });
    for (const k of KEYS) expect(g[k]).toBeCloseTo((SEASON_GRADE.autumn[k] + SEASON_GRADE.winter[k]) / 2, 10);
  });

  it('is continuous through every season change of the cycle', () => {
    const L = SEASONS.lengthMs;
    for (let i = 1; i <= 4; i++) {
      let prev = seasonGrade(seasonAt(i * L - SEASONS.blendMs - 600, 'cycle'));
      for (let t = i * L - SEASONS.blendMs; t <= i * L + 600; t += 600) {
        const g = seasonGrade(seasonAt(t, 'cycle'));
        for (const k of KEYS) expect(Math.abs(g[k] - prev[k])).toBeLessThan(0.02);
        prev = g;
      }
    }
  });
});

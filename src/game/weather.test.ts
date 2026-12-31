import { describe, expect, it } from 'vitest';
import { SEASONS, WEATHER } from '../config/visual';
import { SEASON_ORDER, type Season } from './seasons';
import { weatherAt, type Weather } from './weather';

const S = WEATHER.spellMs;
const KINDS: Weather[] = ['clear', 'rain', 'storm', 'snow', 'fog'];

function sample(season: Season, n: number, seed = 7): Weather[] {
  const out: Weather[] = [];
  for (let i = 0; i < n; i++) out.push(weatherAt(i * S, seed, season).current);
  return out;
}

describe('weatherAt', () => {
  it('odds rows sum to 1 with the required zeros', () => {
    for (const s of SEASON_ORDER) {
      const sum = KINDS.reduce((a, k) => a + WEATHER.odds[s][k], 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    expect(WEATHER.odds.winter.rain + WEATHER.odds.winter.storm).toBe(0);
    for (const s of ['spring', 'summer', 'autumn'] as const) expect(WEATHER.odds[s].snow).toBe(0);
  });
  it('is deterministic', () => {
    for (const t of [0, 5e5, 7.7e6]) {
      expect(weatherAt(t, 42, 'cycle')).toEqual(weatherAt(t, 42, 'cycle'));
    }
  });
  it('changes only at spell boundaries', () => {
    expect(weatherAt(S + 1, 3, 'summer').current).toBe(weatherAt(2 * S - 1, 3, 'summer').current);
  });
  it('differs between seeds', () => {
    const a = sample('summer', 60, 1);
    const b = sample('summer', 60, 2);
    expect(a).not.toEqual(b);
  });
  it('never rains in winter nor snows in summer', () => {
    for (const w of sample('winter', 2000)) expect(['rain', 'storm']).not.toContain(w);
    for (const w of sample('summer', 2000)) expect(w).not.toBe('snow');
  });
  it('matches the odds over a large sample', () => {
    for (const s of SEASON_ORDER) {
      const ws = sample(s, 4000);
      for (const k of KINDS) {
        const share = ws.filter((w) => w === k).length / ws.length;
        expect(Math.abs(share - WEATHER.odds[s][k])).toBeLessThanOrEqual(0.04);
      }
    }
  });
  it('fades from 0 to 1 over fadeMs after a spell start', () => {
    const start = 5 * S;
    expect(weatherAt(start, 9, 'summer').fade).toBe(0);
    expect(weatherAt(start + WEATHER.fadeMs / 2, 9, 'summer').fade).toBeCloseTo(0.5, 10);
    expect(weatherAt(start + WEATHER.fadeMs, 9, 'summer').fade).toBe(1);
    expect(weatherAt(start + S - 1, 9, 'summer').fade).toBe(1);
  });
  it('previous is the earlier spell weather; first spell has none', () => {
    const w = weatherAt(5 * S + 1, 9, 'autumn');
    expect(w.previous).toBe(weatherAt(4 * S, 9, 'autumn').current);
    const first = weatherAt(0, 9, 'autumn');
    expect(first.fade).toBe(1);
    expect(first.previous).toBe(first.current);
  });
  it('uses the season at the spell start in cycle mode', () => {
    const L = SEASONS.lengthMs;
    let winterSnow = 0;
    for (let spell = 0; spell < ((4 * L) / S) * 4; spell++) {
      const start = spell * S;
      const season = SEASON_ORDER[Math.floor(start / L) % 4];
      for (const t of [start, start + S / 2, start + S - 1]) {
        const w = weatherAt(t, 11, 'cycle').current;
        if (season !== 'winter') expect(w).not.toBe('snow');
        else {
          expect(['rain', 'storm']).not.toContain(w);
          if (w === 'snow' && t === start) winterSnow++;
        }
      }
    }
    expect(winterSnow).toBeGreaterThan(0);
  });
  it('clamps negative time', () => {
    expect(weatherAt(-1, 1, 'cycle')).toEqual(weatherAt(0, 1, 'cycle'));
  });
  it('treats non-finite time as 0', () => {
    for (const ms of [NaN, Infinity, -Infinity]) expect(weatherAt(ms, 1, 'cycle')).toEqual(weatherAt(0, 1, 'cycle'));
  });
});

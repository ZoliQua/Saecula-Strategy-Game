import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WIND } from '../config/visual';
import { seasonAt } from './seasons';
import type { Weather, WeatherState } from './weather';
import {
  autumnWeight,
  gust,
  isDeciduous,
  leafRate,
  swayDx,
  windDirection,
  windStrength,
  wrapTime,
  type WindDir,
} from './wind';

const full = (w: Weather): WeatherState => ({ current: w, previous: w, fade: 1 });
const dir: WindDir = windDirection(7);

describe('windStrength', () => {
  it('orders the weathers', () => {
    const s = (w: Weather) => windStrength(full(w));
    expect(s('clear')).toBeLessThan(s('rain'));
    expect(s('rain')).toBeLessThan(s('storm'));
    expect(s('fog')).toBeLessThan(s('rain'));
    expect(s('snow')).toBeLessThan(s('rain'));
  });
  it('cross-fades', () => {
    const mid = windStrength({ current: 'storm', previous: 'rain', fade: 0.5 });
    expect(mid).toBeCloseTo((WIND.strength.rain + WIND.strength.storm) / 2, 12);
    expect(windStrength({ current: 'storm', previous: 'rain', fade: 1 })).toBeCloseTo(WIND.strength.storm, 12);
  });
  it('is finite for a NaN fade', () => {
    expect(Number.isFinite(windStrength({ current: 'storm', previous: 'rain', fade: NaN }))).toBe(true);
  });
});

describe('windDirection', () => {
  it('is a unit vector inside the cone and deterministic', () => {
    const c = Math.cos((WIND.dirConeDeg * Math.PI) / 180);
    for (let seed = 0; seed < 100; seed++) {
      const d = windDirection(seed);
      expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12);
      expect(d.x).toBeGreaterThanOrEqual(c - 1e-12);
      expect(windDirection(seed)).toEqual(d);
    }
  });
  it('varies with the seed', () => {
    const set = new Set<number>();
    for (let seed = 1; seed <= 50; seed++) set.add(windDirection(seed).y);
    expect(set.size).toBeGreaterThanOrEqual(10);
  });
  it('survives a non-finite seed', () => {
    const d = windDirection(NaN);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12);
  });
});

describe('gust', () => {
  it('stays within bounds, is calm at strength 0, deterministic', () => {
    const str = 0.8;
    for (let i = 0; i < 200; i++) {
      const x = (i * 137) % 1900 - 900;
      const y = (i * 71) % 1300 - 600;
      const t = i * 0.37;
      const g = gust(x, y, t, dir, str);
      expect(g).toBeGreaterThanOrEqual(1);
      expect(g).toBeLessThanOrEqual(1 + WIND.gust.amp * str + 1e-12);
      expect(gust(x, y, t, dir, 0)).toBe(1);
      expect(gust(x, y, t, dir, str)).toBe(g);
    }
  });
  it('repeats each wavelength along the wind', () => {
    const a = gust(100, 50, 3, dir, 1);
    const b = gust(100 + dir.x * WIND.gust.wavelengthPx, 50 + dir.y * WIND.gust.wavelengthPx, 3, dir, 1);
    expect(b).toBeCloseTo(a, 9);
  });
  it('the peak travels downwind', () => {
    const k = (2 * Math.PI) / WIND.gust.wavelengthPx;
    // peak where k·s − rate·t = π/2 → s = (π/2 + rate·t) / k
    const along = (t: number) => (Math.PI / 2 + WIND.gust.rate * t) / k;
    const at = (t: number, s: number) => gust(s * dir.x, s * dir.y, t, dir, 1);
    expect(at(0, along(0))).toBeCloseTo(1 + WIND.gust.amp, 9);
    expect(at(5, along(5))).toBeCloseTo(1 + WIND.gust.amp, 9);
    expect(along(5)).toBeGreaterThan(along(0));
    expect(at(5, along(0))).toBeLessThan(1 + WIND.gust.amp - 1e-3);
  });
  it('is finite for non-finite inputs', () => {
    expect(gust(NaN, Infinity, NaN, dir, 1)).toBeGreaterThanOrEqual(1);
    expect(gust(0, 0, 0, dir, NaN)).toBe(1);
  });
});

describe('swayDx', () => {
  it('is zero at the base and in calm', () => {
    expect(swayDx(0, 1, 10, 20, 3, dir, 1)).toBeCloseTo(0, 12);
    expect(swayDx(80, 1, 10, 20, 3, dir, 0)).toBeCloseTo(0, 12);
  });
  it('grows linearly with reach', () => {
    const a = swayDx(20, 0.7, 5, 5, 2, dir, 0.8);
    const b = swayDx(60, 0.7, 5, 5, 2, dir, 0.8);
    expect(b).toBeCloseTo(3 * a, 9);
  });
  it('differs between phases', () => {
    expect(swayDx(60, 0.3, 5, 5, 2, dir, 0.8)).not.toBeCloseTo(swayDx(60, 2.1, 5, 5, 2, dir, 0.8), 3);
  });
  it('leans downwind on average', () => {
    let sum = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) sum += swayDx(60, 1.3, 0, 0, (i / n) * WIND.sway.wrapSec, dir, 0.5);
    expect(Math.sign(sum)).toBe(Math.sign(dir.x));
  });
  it('is finite for non-finite inputs', () => {
    expect(Number.isFinite(swayDx(NaN, NaN, NaN, NaN, NaN, dir, NaN))).toBe(true);
  });
});

describe('wrapTime', () => {
  it('is a whole number of periods of every rate', () => {
    for (const r of [...WIND.sway.rates, WIND.gust.rate]) {
      const n = (r * WIND.sway.wrapSec) / (2 * Math.PI);
      expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9);
    }
  });
  it('makes sway seamless across the wrap', () => {
    const t = 3.3;
    const a = swayDx(60, 0.9, 40, 20, t, dir, 1);
    const b = swayDx(60, 0.9, 40, 20, t + WIND.sway.wrapSec, dir, 1);
    expect(b).toBeCloseTo(a, 6);
  });
  it('stays in [0, wrapSec)', () => {
    for (const ms of [0, 1234, 1e9, -5000, NaN, Infinity]) {
      const t = wrapTime(ms);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(WIND.sway.wrapSec);
    }
  });
});

describe('autumnWeight', () => {
  it('blends in and out of autumn', () => {
    expect(autumnWeight(seasonAt(0, 'autumn'))).toBe(1);
    expect(autumnWeight(seasonAt(0, 'summer'))).toBe(0);
    expect(autumnWeight({ current: 'autumn', next: 'winter', blend: 0.25, remainingMs: 1 })).toBeCloseTo(0.75, 12);
    expect(autumnWeight({ current: 'summer', next: 'autumn', blend: 0.5, remainingMs: 1 })).toBeCloseTo(0.5, 12);
  });
});

describe('isDeciduous', () => {
  it('flags variants 1, 3, 5, 6', () => {
    for (const v of [1, 3, 5, 6]) expect(isDeciduous(v)).toBe(true);
    for (const v of [0, 2, 4, 7]) expect(isDeciduous(v)).toBe(false);
  });
});

describe('leafRate', () => {
  it('follows autumn, snow, storm and the wind floor', () => {
    const clear = full('clear');
    expect(leafRate(0, 1, clear)).toBe(0);
    expect(leafRate(1, windStrength(full('snow')), full('snow'))).toBe(0);
    const stormRate = leafRate(1, windStrength(full('storm')), full('storm'));
    expect(stormRate).toBeGreaterThan(leafRate(1, windStrength(clear), clear));
    expect(leafRate(1, 0, clear)).toBeGreaterThan(0);
    expect(Number.isFinite(leafRate(NaN, NaN, clear))).toBe(true);
  });
});

describe('source', () => {
  it('is Phaser-free and deterministic', () => {
    const src = readFileSync(new URL('./wind.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/phaser/i);
    expect(src).not.toContain('Math.random');
  });
});

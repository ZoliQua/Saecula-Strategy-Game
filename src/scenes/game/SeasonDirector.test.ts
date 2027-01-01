import { describe, expect, it } from 'vitest';
import { isIdentityGrade, type SeasonGrade } from '../../game/seasonGrade';
import type { SeasonState } from '../../game/seasons';
import { weatherAt, type WeatherState } from '../../game/weather';
import { SEASONS, WEATHER } from '../../config/visual';
import { SeasonDirector, seasonPortFor, type SeasonPort } from './SeasonDirector';
import type { SeasonTarget } from '../../map/seasonTarget';

interface Log {
  grades: SeasonGrade[];
  pipelines: boolean[];
  weathers: Array<{ w: WeatherState; s: SeasonState }>;
  snows: number[];
}

function fakePort(): { port: SeasonPort; log: Log } {
  const log: Log = { grades: [], pipelines: [], weathers: [], snows: [] };
  return {
    log,
    port: {
      setGrade: (g) => log.grades.push({ ...g }),
      usePipeline: (on) => log.pipelines.push(on),
      onWeather: (w, s) => log.weathers.push({ w, s }),
      onSnow: (a) => log.snows.push(a),
    },
  };
}

const WINTER_MS = 2_750_000; // cycle: spring 0, summer 900 000, autumn 1 800 000, winter 2 700 000

describe('SeasonDirector', () => {
  it('fixed summer keeps the plain pipeline and never sends a non-identity grade', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'summer', seed: 7 });
    for (let ms = 0; ms < 3_600_000; ms += 7_000) d.apply(ms);
    expect(log.pipelines).toEqual([false]);
    expect(log.grades.every(isIdentityGrade)).toBe(true);
    expect(d.season.current).toBe('summer');
  });

  it('a cycle restored in winter is fully applied on the very first apply', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'cycle', seed: 7 });
    d.apply(WINTER_MS);
    expect(log.pipelines).toEqual([true]);
    expect(log.grades).toHaveLength(1);
    expect(log.grades[0]?.snow).toBe(1);
    expect(log.snows).toEqual([1]);
    expect(log.weathers).toHaveLength(1);
    expect(d.season.current).toBe('winter');
  });

  it('pushes the grade only when it moves by more than 0.002 (no per-frame uniform churn)', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'cycle', seed: 7 });
    // Inside the autumn → winter blend: the grade moves a little every frame.
    const start = 3 * SEASONS.lengthMs - SEASONS.blendMs;
    let frames = 0;
    for (let ms = start; ms <= start + SEASONS.blendMs; ms += 16) {
      d.apply(ms);
      frames++;
    }
    expect(log.grades.length).toBeGreaterThan(10);
    expect(log.grades.length).toBeLessThan(frames / 4);
    for (let i = 1; i < log.grades.length; i++) {
      const a = log.grades[i - 1] as SeasonGrade;
      const b = log.grades[i] as SeasonGrade;
      const moved = Math.max(...(Object.keys(a) as (keyof SeasonGrade)[]).map((k) => Math.abs(a[k] - b[k])));
      // Either a real move, or a snap onto an exact endpoint (0 or 1).
      expect(moved > 0.002 || Object.values(b).some((v) => v === 0 || v === 1)).toBe(true);
    }
    // The blend ends exactly on the winter target, not 0.002 short of it.
    expect(log.grades.at(-1)?.snow).toBe(1);
  });

  it('fires the weather hook on change only', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'winter', seed: 11 });
    // Middle of a spell, after its fade: nothing changes for a while.
    const mid = WEATHER.spellMs * 3 + WEATHER.fadeMs + 1000;
    d.apply(mid);
    const n = log.weathers.length;
    for (let ms = mid; ms < mid + 30_000; ms += 16) d.apply(ms);
    expect(log.weathers.length).toBe(n);
    // Across the next spell boundary and its fade the hook fires, ending at fade 1.
    for (let ms = WEATHER.spellMs * 4 - 100; ms < WEATHER.spellMs * 4 + WEATHER.fadeMs + 500; ms += 16) d.apply(ms);
    expect(log.weathers.length).toBeGreaterThan(n);
    expect(log.weathers.at(-1)?.w.fade).toBe(1);
  });

  it('apply with the same game ms twice is a no-op (paused game)', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'cycle', seed: 3 });
    d.apply(2_000_000);
    const counts = [log.grades.length, log.pipelines.length, log.weathers.length, log.snows.length];
    d.apply(2_000_000);
    d.apply(2_000_000);
    expect([log.grades.length, log.pipelines.length, log.weathers.length, log.snows.length]).toEqual(counts);
  });

  it('switches back to the plain pipeline when a cycle reaches summer', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'cycle', seed: 3 });
    for (let ms = 0; ms <= SEASONS.lengthMs + SEASONS.blendMs; ms += 500) d.apply(ms);
    expect(log.pipelines).toEqual([true, false]);
    expect(isIdentityGrade(log.grades.at(-1) as SeasonGrade)).toBe(true);
  });

  it('snow hook follows the grade snow, only on change', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'autumn', seed: 3 });
    for (let ms = 0; ms < 100_000; ms += 16) d.apply(ms);
    expect(log.snows).toEqual([0]);
  });
});

describe('seasonPortFor', () => {
  function fakeTarget(): { target: SeasonTarget; calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      target: {
        setGrade: () => calls.push('grade'),
        setWaterCold: (v) => calls.push(`water:${v}`),
        setSeasonPipelines: (on) => calls.push(`pipes:${on}`),
      },
    };
  }

  it('drives the target when the season pipelines exist', () => {
    const { target, calls } = fakeTarget();
    const port = seasonPortFor(target, true);
    port.usePipeline(true);
    port.setGrade({ greenToAutumn: 0, greenBoost: 0, snow: 1, bare: 0.7, waterCold: 1 });
    expect(calls).toEqual(['pipes:true', 'grade', 'water:1']);
  });

  it('is a no-op without the pipelines (canvas renderer): summer colours only', () => {
    const { target, calls } = fakeTarget();
    const port = seasonPortFor(target, false);
    port.usePipeline(true);
    port.setGrade({ greenToAutumn: 0, greenBoost: 0, snow: 1, bare: 0.7, waterCold: 1 });
    expect(calls).toEqual([]);
  });

  it('forwards snow to the roof overlay only when the season pipelines exist', () => {
    const snows: number[] = [];
    const ready = seasonPortFor(fakeTarget().target, true, (a) => snows.push(a));
    ready.onSnow?.(0.6);
    expect(snows).toEqual([0.6]);
    expect(seasonPortFor(fakeTarget().target, false, (a) => snows.push(a)).onSnow).toBeUndefined();
    expect(seasonPortFor(fakeTarget().target, true).onSnow).toBeUndefined();
    expect(ready.onWeather).toBeUndefined();
  });

  it('forwards the weather whether or not the season pipelines exist (particles, light, sound, chip)', () => {
    const seen: string[] = [];
    const weather = (w: WeatherState) => seen.push(w.current);
    const w: WeatherState = { current: 'rain', previous: 'clear', fade: 1 };
    const s = { current: 'autumn', next: 'winter', blend: 0, remainingMs: 1 } as SeasonState;
    seasonPortFor(fakeTarget().target, true, undefined, weather).onWeather?.(w, s);
    seasonPortFor(fakeTarget().target, false, undefined, weather).onWeather?.(w, s);
    expect(seen).toEqual(['rain', 'rain']);
  });
});

describe('SeasonDirector.forceWeather (dev __weather)', () => {
  it('fades the forced weather in over WEATHER.fadeMs, then back to the schedule on null', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'summer', seed: 7 });
    d.apply(1000);
    const before = d.weather.current;
    const forced = before === 'storm' ? 'fog' : 'storm';
    d.forceWeather(forced);
    d.apply(1000);
    expect(d.weather).toMatchObject({ current: forced, fade: 0 });
    d.apply(1000 + WEATHER.fadeMs / 2);
    expect(d.weather.fade).toBeCloseTo(0.5, 5);
    d.apply(1000 + WEATHER.fadeMs * 2);
    expect(d.weather).toMatchObject({ current: forced, fade: 1 });
    expect(log.weathers.at(-1)?.w.current).toBe(forced);
    d.forceWeather(null);
    d.apply(1000 + WEATHER.fadeMs * 2);
    expect(d.weather).toEqual(weatherAt(1000 + WEATHER.fadeMs * 2, 7, 'summer'));
    expect(log.weathers.at(-1)?.w).toEqual(d.weather);
  });

  it('re-applies after a force even at the same game ms (a paused game)', () => {
    const { port, log } = fakePort();
    const d = new SeasonDirector(port, { season: 'winter', seed: 11 });
    d.apply(5000);
    const n = log.weathers.length;
    d.forceWeather('snow');
    d.apply(5000);
    expect(log.weathers.length).toBeGreaterThanOrEqual(n);
    expect(d.weather.current).toBe('snow');
  });
});

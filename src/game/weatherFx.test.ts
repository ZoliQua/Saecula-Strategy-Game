import { describe, expect, it } from 'vitest';
import { WEATHER, WEATHER_FX } from '../config/visual';
import { seasonAt } from './seasons';
import type { Weather, WeatherState } from './weather';
import { emission, flashAlpha, precipitation, StrikeClock, strikeIn, strikeSlot, weatherFxParams } from './weatherFx';
import { WEATHER_KINDS } from './weather';

const full = (w: Weather): WeatherState => ({ current: w, previous: w, fade: 1 });
const summer = seasonAt(0, 'summer');
const winter = seasonAt(0, 'winter');

describe('weatherFxParams', () => {
  it('clear: no particles, no veil, no lightning, full light', () => {
    const p = weatherFxParams(full('clear'), summer);
    expect(p.rate).toBe(0);
    expect(p.kind).toBeNull();
    expect(p.fogAlpha).toBe(0);
    expect(p.ambientScale).toBe(1);
    expect(p.lightningEveryMs).toBeNull();
  });

  it('a full storm: ambient 0.78, rain at the cap, lightning interval set', () => {
    const p = weatherFxParams(full('storm'), summer);
    expect(p.ambientScale).toBeCloseTo(0.78, 10);
    expect(p.kind).toBe('rain');
    expect(p.rate).toBe(WEATHER.maxDrops);
    expect(p.lightningEveryMs).toBeGreaterThan(0);
    expect(p.wind).toBe(1);
  });

  it('half way from rain to clear: half the rain rate, ambient 0.94', () => {
    const rain = weatherFxParams(full('rain'), summer);
    const half = weatherFxParams({ current: 'clear', previous: 'rain', fade: 0.5 }, summer);
    expect(half.kind).toBe('rain');
    expect(half.rate).toBeCloseTo(rain.rate / 2, 10);
    expect(half.ambientScale).toBeCloseTo(0.94, 10);
    expect(half.lightningEveryMs).toBeNull();
  });

  it('the rate never passes WEATHER.maxDrops, at any fade between any two weathers', () => {
    const kinds: Weather[] = ['clear', 'rain', 'storm', 'snow', 'fog'];
    for (const a of kinds)
      for (const b of kinds)
        for (let f = 0; f <= 1; f += 0.125) {
          const p = weatherFxParams({ current: b, previous: a, fade: f }, winter);
          expect(p.rate).toBeLessThanOrEqual(WEATHER.maxDrops);
          expect(p.rate).toBeGreaterThanOrEqual(0);
          expect(p.ambientScale).toBeGreaterThanOrEqual(0.78 - 1e-9);
          expect(p.ambientScale).toBeLessThanOrEqual(1);
        }
  });

  it('snow particles only for snow; fog only gives the veil', () => {
    const kinds: Weather[] = ['clear', 'rain', 'storm', 'fog'];
    for (const k of kinds) expect(weatherFxParams(full(k), winter).kind).not.toBe('snow');
    expect(weatherFxParams(full('snow'), winter).kind).toBe('snow');
    const fog = weatherFxParams(full('fog'), summer);
    expect(fog.kind).toBeNull();
    expect(fog.fogAlpha).toBe(WEATHER_FX.veil.fog);
    expect(fog.ambientScale).toBeCloseTo(0.9, 10);
    expect(weatherFxParams(full('snow'), winter).ambientScale).toBeCloseTo(0.95, 10);
  });

  it('the veil tint follows the season', () => {
    expect(weatherFxParams(full('fog'), winter).veilTint).toBe(WEATHER_FX.veilTint.winter);
    expect(weatherFxParams(full('fog'), summer).veilTint).toBe(WEATHER_FX.veilTint.summer);
  });
});

describe('lightning schedule', () => {
  it('is deterministic per seed and slot, and none below the storm threshold', () => {
    for (let slot = 0; slot < 50; slot++) {
      expect(strikeIn(42, slot, 1)).toEqual(strikeIn(42, slot, 1));
      expect(strikeIn(42, slot, WEATHER_FX.lightning.minStorm - 0.01)).toBeNull();
    }
  });

  it('strikes fall inside their slot, thunder 0.6–2.5 s later, power 0.6..1', () => {
    let strikes = 0;
    for (let slot = 0; slot < 400; slot++) {
      const s = strikeIn(7, slot, 1);
      if (!s) continue;
      strikes++;
      expect(strikeSlot(s.atMs)).toBe(slot);
      expect(s.thunderDelayMs).toBeGreaterThanOrEqual(600);
      expect(s.thunderDelayMs).toBeLessThanOrEqual(2_500);
      expect(s.power).toBeGreaterThanOrEqual(0.6);
      expect(s.power).toBeLessThanOrEqual(1);
    }
    // About `chance` of the slots in a full storm.
    expect(strikes / 400).toBeGreaterThan(WEATHER_FX.lightning.chance - 0.1);
    expect(strikes / 400).toBeLessThan(WEATHER_FX.lightning.chance + 0.1);
  });

  it('different seeds give different strikes', () => {
    const a = Array.from({ length: 20 }, (_, i) => strikeIn(1, i, 1)?.atMs ?? -1);
    const b = Array.from({ length: 20 }, (_, i) => strikeIn(2, i, 1)?.atMs ?? -1);
    expect(a).not.toEqual(b);
  });
});

describe('lightning flash', () => {
  it('is brief (≤ 150 ms) and never brighter than flashAlpha', () => {
    const { flashMs, flashAlpha: peak } = WEATHER_FX.lightning;
    expect(flashMs).toBeLessThanOrEqual(150);
    let max = 0;
    for (let ms = 0; ms <= 200; ms += 1) max = Math.max(max, flashAlpha(ms, 1));
    expect(max).toBeLessThanOrEqual(peak + 1e-9);
    expect(max).toBeGreaterThan(peak * 0.9);
    expect(flashAlpha(flashMs, 1)).toBe(0);
    expect(flashAlpha(-1, 1)).toBe(0);
    expect(flashAlpha(20, 0.5)).toBeCloseTo(flashAlpha(20, 1) / 2, 10);
  });
});

describe('emission', () => {
  it('keeps the wanted number alive: quantity / frequency × life ≈ alive, bursts at most per frame', () => {
    for (const [alive, life] of [[600, 440], [40, 440], [360, 6250], [1, 300]] as const) {
      const e = emission(alive, life)!;
      expect(e.frequency).toBeGreaterThanOrEqual(16 - 1e-9);
      expect((e.quantity / e.frequency) * life).toBeCloseTo(alive, 6);
    }
    expect(emission(0, 400)).toBeNull();
    expect(emission(0.4, 400)).toBeNull();
    expect(emission(10, 0)).toBeNull();
  });
});

describe('precipitation', () => {
  it('the three emitter caps share one WEATHER.maxDrops budget over every weather pair, fade step and season', () => {
    let peak = 0;
    for (const season of [summer, winter, seasonAt(0, 'autumn'), seasonAt(0, 'spring')])
      for (const previous of WEATHER_KINDS)
        for (const current of WEATHER_KINDS)
          for (let i = 0; i <= 20; i++) {
            const q = precipitation(weatherFxParams({ current, previous, fade: i / 20 }, season));
            const sum = q.caps.rain + q.caps.splash + q.caps.snow;
            expect(sum).toBeLessThanOrEqual(WEATHER.maxDrops);
            for (const c of Object.values(q.caps)) expect(c).toBeGreaterThanOrEqual(1);
            expect(q.rain + q.splash + q.snow).toBeLessThanOrEqual(WEATHER.maxDrops);
            peak = Math.max(peak, sum);
          }
    // A full storm uses (nearly) the whole budget.
    expect(peak).toBeGreaterThan(WEATHER.maxDrops * 0.9);
  });

  it('splashes are part of the drops, and a small shower keeps headroom over its wanted count', () => {
    const q = precipitation(weatherFxParams(full('rain'), summer));
    expect(q.rain + q.splash).toBe(Math.round(weatherFxParams(full('rain'), summer).rate));
    expect(q.caps.rain).toBeGreaterThan(q.rain);
    expect(q.caps.splash).toBeGreaterThan(q.splash);
    expect(q.snow).toBe(0);
    expect(q.caps.snow).toBe(1);
  });
});

describe('StrikeClock', () => {
  const slotMs = WEATHER_FX.lightning.slotMs;
  /** The first slot (seed 7, full storm) that holds a strike. */
  const firstStrike = () => {
    for (let slot = 0; slot < 500; slot++) {
      const s = strikeIn(7, slot, 1);
      if (s) return { slot, s };
    }
    throw new Error('no strike');
  };

  it('fires each due strike once, on the game clock', () => {
    const { slot, s } = firstStrike();
    const c = new StrikeClock(7);
    expect(c.due(slot * slotMs, 1)).toBeNull();
    expect(c.due(s.atMs - 1, 1)).toBeNull();
    expect(c.due(s.atMs, 1)).toEqual(s);
    expect(c.due(s.atMs + 50, 1)).toBeNull();
    expect(new StrikeClock(7).due(s.atMs, null)).toBeNull();
  });

  it('after reset (effects switched back on) a strike already past is skipped, not fired at once', () => {
    const { slot, s } = firstStrike();
    const c = new StrikeClock(7);
    expect(c.due(slot * slotMs, 1)).toBeNull();
    // Effects off over the strike, back on later in the same slot.
    c.reset();
    expect(c.due(s.atMs + 10, 1)).toBeNull();
    expect(c.due(s.atMs + 20, 1)).toBeNull();
    // Without the reset the stale strike would fire right away.
    const stale = new StrikeClock(7);
    stale.due(slot * slotMs, 1);
    expect(stale.due(s.atMs + 10, 1)).toEqual(s);
  });
});

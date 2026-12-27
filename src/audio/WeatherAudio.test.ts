import { describe, expect, it } from 'vitest';
import { WEATHER_AUDIO } from '../config/audio';
import type { LoopSink } from './AudioManager';
import type { SfxKey } from './sfx/catalogue';
import { WeatherAudio } from './WeatherAudio';

function recorder() {
  const loops = new Map<SfxKey, number>();
  const shots: [SfxKey, number][] = [];
  let calls = 0;
  const sink: LoopSink = {
    setLoop: (key, gain) => {
      calls++;
      loops.set(key, gain);
    },
    playSFX: (key, volume = 1) => shots.push([key, volume]),
  };
  return { sink, loops, shots, calls: () => calls };
}

describe('WeatherAudio (M37)', () => {
  it('rain and wind loops follow the intensities; stop silences both', () => {
    const r = recorder();
    const a = new WeatherAudio(r.sink);
    a.set(1, 0.5);
    expect(r.loops.get('weather_rain')).toBeCloseTo(WEATHER_AUDIO.rain, 5);
    expect(r.loops.get('weather_wind')!).toBeGreaterThan(0);
    expect(r.loops.get('weather_wind')!).toBeLessThanOrEqual(WEATHER_AUDIO.wind * 0.5 + 1e-9);
    a.stop();
    expect(r.loops.get('weather_rain')).toBe(0);
    expect(r.loops.get('weather_wind')).toBe(0);
  });

  it('gusts move the wind over time, between 1 − depth and 1', () => {
    const r = recorder();
    const a = new WeatherAudio(r.sink);
    a.set(0, 1);
    const seen: number[] = [];
    for (let i = 0; i < 600; i++) {
      a.update(100);
      seen.push(a.gust());
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(1 - WEATHER_AUDIO.gustDepth - 1e-9);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1 + 1e-9);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(WEATHER_AUDIO.gustDepth * 0.5);
  });

  it('does not flood the sink: tiny changes are skipped', () => {
    const r = recorder();
    const a = new WeatherAudio(r.sink);
    a.set(0.5, 0);
    const before = r.calls();
    a.set(0.5005, 0);
    a.set(0.5, 0);
    expect(r.calls()).toBe(before);
  });

  it('thunder plays at its power', () => {
    const r = recorder();
    new WeatherAudio(r.sink).thunder(0.7);
    expect(r.shots).toEqual([['thunder', 0.7 * WEATHER_AUDIO.thunder]]);
  });

  it('pause mutes both beds and drops thunder; resume brings the beds back at their level', () => {
    const r = recorder();
    const a = new WeatherAudio(r.sink);
    a.set(1, 1);
    const rain = r.loops.get('weather_rain')!;
    a.pause();
    expect(r.loops.get('weather_rain')).toBe(0);
    expect(r.loops.get('weather_wind')).toBe(0);
    a.update(500);
    a.set(1, 1);
    expect(r.loops.get('weather_rain')).toBe(0);
    a.thunder(1);
    expect(r.shots).toEqual([]);
    a.resume();
    expect(r.loops.get('weather_rain')!).toBeCloseTo(rain, 1);
    expect(r.loops.get('weather_wind')!).toBeGreaterThan(0);
    a.thunder(1);
    expect(r.shots.length).toBe(1);
  });

  it('a pause while stopped stays silent after resume', () => {
    const r = recorder();
    const a = new WeatherAudio(r.sink);
    a.set(1, 1);
    a.stop();
    a.pause();
    a.resume();
    expect(r.loops.get('weather_rain')).toBe(0);
    expect(r.loops.get('weather_wind')).toBe(0);
  });
});

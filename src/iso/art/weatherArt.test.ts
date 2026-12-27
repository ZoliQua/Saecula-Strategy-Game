import { beforeAll, describe, expect, it } from 'vitest';
import { WEATHER_ART } from '../../config/visual';
import { installRecordingCanvas } from './testing/recordingCanvas.testkit';
import { fogVeilPixels, generateWeatherArt, rainStreakPixels, snowflakePixels, splashPixels, WEATHER_KEYS, type Pixels } from './weatherArt';

beforeAll(() => installRecordingCanvas());

const alphaAt = (p: Pixels, x: number, y: number): number => p.data[(y * p.width + x) * 4 + 3] ?? -1;
const painters = { rain: rainStreakPixels, splash: splashPixels, snow: snowflakePixels, fog: fogVeilPixels };

describe('weather art (M37)', () => {
  it('every painter is deterministic, fills exactly its canvas and is not empty', () => {
    for (const [name, paint] of Object.entries(painters)) {
      const a = paint();
      expect(a.data.length, name).toBe(a.width * a.height * 4);
      expect(paint().data, name).toEqual(a.data);
      let opaque = 0;
      for (let i = 3; i < a.data.length; i += 4) opaque += a.data[i]! > 0 ? 1 : 0;
      expect(opaque, name).toBeGreaterThan(0);
    }
  });

  it('textures are tiny: all four under 0.3 MB', () => {
    const bytes = Object.values(painters).reduce((s, paint) => s + paint().data.length, 0);
    expect(bytes).toBeLessThan(0.3 * 1024 * 1024);
  });

  it('the rain streak brightens toward its head; the flake and splash fade to clear edges', () => {
    const r = rainStreakPixels();
    const mid = (r.width - 1) / 2;
    expect(alphaAt(r, mid, r.height - 3)).toBeGreaterThan(alphaAt(r, mid, 4));
    expect(alphaAt(r, mid, 0)).toBe(0);
    const s = snowflakePixels();
    expect(alphaAt(s, 0, 0)).toBe(0);
    expect(alphaAt(s, s.width >> 1, s.height >> 1)).toBeGreaterThan(200);
    const sp = splashPixels();
    expect(alphaAt(sp, 0, 0)).toBe(0);
  });

  it('the fog veil tiles seamlessly and keeps clear gaps between its puffs', () => {
    const f = fogVeilPixels();
    const n = WEATHER_ART.fog.size;
    let seam = 0;
    let inner = 0;
    for (let y = 0; y < n; y++) {
      seam = Math.max(seam, Math.abs(alphaAt(f, n - 1, y) - alphaAt(f, 0, y)), Math.abs(alphaAt(f, y, n - 1) - alphaAt(f, y, 0)));
      inner = Math.max(inner, Math.abs(alphaAt(f, 101, y) - alphaAt(f, 100, y)));
    }
    // Across the wrap the step is no larger than between any two neighbours inside.
    expect(seam).toBeLessThanOrEqual(inner + 2);
    let clear = 0;
    for (let i = 3; i < f.data.length; i += 4) clear += f.data[i] === 0 ? 1 : 0;
    expect(clear / (n * n)).toBeGreaterThan(0.05);
    expect(clear / (n * n)).toBeLessThan(0.8);
  });

  it('generateWeatherArt registers each texture once', () => {
    const added: string[] = [];
    const textures = { exists: (k: string) => added.includes(k), addCanvas: (k: string) => added.push(k), remove: () => undefined };
    generateWeatherArt({ textures } as never);
    generateWeatherArt({ textures } as never);
    expect(added.sort()).toEqual(Object.values(WEATHER_KEYS).sort());
  });
});

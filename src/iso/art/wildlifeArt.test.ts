import { beforeAll, describe, expect, it } from 'vitest';
import { installRecordingCanvas } from './testing/recordingCanvas.testkit';
import type { Pixels } from './weatherArt';
import { ART_SCALE } from './canvas';
import { generateWildlifeArt, paintBirdShadow, paintBirdStrip, paintDrop, paintFish, paintRing, WILDLIFE_KEYS, WILDLIFE_WORLD } from './wildlifeArt';

beforeAll(() => installRecordingCanvas());

const painters: Record<string, () => Pixels> = {
  crow: () => paintBirdStrip('crow'),
  gull: () => paintBirdStrip('gull'),
  fish: paintFish,
  ring: paintRing,
  drop: paintDrop,
  shadow: paintBirdShadow,
};
const opaque = (p: Pixels): number => p.data.reduce((n, v, i) => n + (i % 4 === 3 && v > 0 ? 1 : 0), 0);
const frame = (p: Pixels, f: number): number[] => {
  const w = p.width / 4;
  const out: number[] = [];
  for (let y = 0; y < p.height; y++) for (let x = f * w; x < (f + 1) * w; x++) out.push(...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4));
  return out;
};

describe('wildlife art', () => {
  it('painters are deterministic, sized and non-empty', () => {
    for (const [name, paint] of Object.entries(painters)) {
      const a = paint();
      expect(a.data.length, name).toBe(a.width * a.height * 4);
      // Painted at ART_SCALE: texture px = world px × ART_SCALE (bird strips hold 4 frames).
      const world = WILDLIFE_WORLD[name as keyof typeof WILDLIFE_WORLD];
      const frames = name === 'crow' || name === 'gull' ? 4 : 1;
      expect(a.width, name).toBe(world.w * ART_SCALE * frames);
      expect(a.height, name).toBe(world.h * ART_SCALE);
      expect(paint().data, name).toEqual(a.data);
      expect(opaque(a), name).toBeGreaterThan(0);
    }
  });
  it('bird strips have four distinct flap frames', () => {
    for (const k of ['crow', 'gull'] as const) {
      const s = paintBirdStrip(k);
      expect(s.width).toBe(WILDLIFE_WORLD[k].w * ART_SCALE * 4);
      const fs = [0, 1, 2, 3].map((f) => JSON.stringify(frame(s, f)));
      expect(new Set(fs).size).toBe(4);
    }
  });
  it('crow is dark, gull is light', () => {
    const lum = (p: Pixels): number => {
      let s = 0;
      let n = 0;
      for (let i = 0; i < p.data.length; i += 4) if ((p.data[i + 3] ?? 0) > 200) { s += p.data[i]! + p.data[i + 1]! + p.data[i + 2]!; n++; }
      return s / n / 3;
    };
    expect(lum(paintBirdStrip('crow'))).toBeLessThan(70);
    expect(lum(paintBirdStrip('gull'))).toBeGreaterThan(150);
  });
  it('birds are legible: crow ~20×14, gull ~24×14 world px, gull wing tips grey', () => {
    expect(WILDLIFE_WORLD.crow).toEqual({ w: 20, h: 14 });
    expect(WILDLIFE_WORLD.gull).toEqual({ w: 24, h: 14 });
    expect(WILDLIFE_WORLD.fish).toEqual({ w: 16, h: 9 });
    // Each crow frame covers a good share of its box (not a speck).
    const crow = paintBirdStrip('crow');
    const frameArea = (crow.width / 4) * crow.height;
    expect(opaque(crow) / 4 / frameArea).toBeGreaterThan(0.12);
    // Gull: some opaque pixels are mid-grey (the wing tips), not all white.
    const g = paintBirdStrip('gull');
    let grey = 0;
    for (let i = 0; i < g.data.length; i += 4) {
      const v = (g.data[i]! + g.data[i + 1]! + g.data[i + 2]!) / 3;
      if (g.data[i + 3]! > 200 && v > 50 && v < 140) grey++;
    }
    expect(grey).toBeGreaterThan(20);
  });
  it('all wildlife textures together stay far under 2 MB', () => {
    const bytes = Object.values(painters).reduce((n, p) => n + p().data.length, 0);
    expect(bytes).toBeLessThan(64 * 1024);
  });
  it('registers each texture once, strips as 4 frames', () => {
    const added: string[] = [];
    const frames: Record<string, number> = {};
    const textures = {
      exists: (k: string) => added.includes(k),
      addCanvas: (k: string) => { added.push(k); },
      remove: () => undefined,
      get: (k: string) => ({ add: () => { frames[k] = (frames[k] ?? 0) + 1; } }),
    };
    generateWildlifeArt({ textures } as never);
    generateWildlifeArt({ textures } as never);
    expect(added.sort()).toEqual(Object.values(WILDLIFE_KEYS).sort());
    expect(frames[WILDLIFE_KEYS.crow]).toBe(4);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { installRecordingCanvas } from './testing/recordingCanvas.testkit';
import type { Pixels } from './weatherArt';
import { ART_SCALE } from './canvas';
import {
  BIT_FRAME,
  PRINT_FRAME,
  TRAIL_KEYS,
  TRAIL_WORLD,
  paintBits,
  paintFoam,
  paintPrints,
  paintSpray,
  trailArtBytes,
} from './trailArt';

beforeAll(() => installRecordingCanvas());

interface Case {
  paint: () => Pixels;
  w: number;
  h: number;
  frames: number;
}
const cases: Record<string, Case> = {
  prints: { paint: paintPrints, w: TRAIL_WORLD.prints.w, h: TRAIL_WORLD.prints.h, frames: 4 },
  foam: { paint: paintFoam, w: TRAIL_WORLD.foam.w, h: TRAIL_WORLD.foam.h, frames: 1 },
  spray: { paint: paintSpray, w: TRAIL_WORLD.spray.w, h: TRAIL_WORLD.spray.h, frames: 1 },
  bits: { paint: paintBits, w: TRAIL_WORLD.bits.w, h: TRAIL_WORLD.bits.h, frames: 5 },
};

const frameOf = (p: Pixels, frames: number, f: number): number[] => {
  const fw = p.width / frames;
  const out: number[] = [];
  for (let y = 0; y < p.height; y++)
    for (let x = f * fw; x < (f + 1) * fw; x++) out.push(...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4));
  return out;
};
const alphaAt = (p: Pixels, x: number, y: number): number => p.data[(y * p.width + x) * 4 + 3] ?? 0;
const meanRgb = (p: Pixels): number => {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    if ((p.data[i + 3] ?? 0) === 0) continue;
    sum += ((p.data[i] ?? 0) + (p.data[i + 1] ?? 0) + (p.data[i + 2] ?? 0)) / 3;
    n++;
  }
  return sum / n;
};

describe('trail art', () => {
  it('keys carry the trail_ prefix the perf tally counts', () => {
    for (const k of Object.values(TRAIL_KEYS)) expect(k.startsWith('trail_')).toBe(true);
    expect(PRINT_FRAME).toEqual({ foot: 0, hoof: 1, wheel: 2, deer: 3 });
    expect(BIT_FRAME).toEqual({ wood: 0, stone: 1, leaf: 2, chaff: 3, drop: 4 });
  });

  for (const [name, c] of Object.entries(cases)) {
    describe(name, () => {
      it('is deterministic, sized TRAIL_WORLD × ART_SCALE and non-empty', () => {
        const a = c.paint();
        expect(a.width).toBe(c.w * ART_SCALE * c.frames);
        expect(a.height).toBe(c.h * ART_SCALE);
        expect(c.paint().data).toEqual(a.data);
        expect(a.data.some((v, i) => i % 4 === 3 && v > 0)).toBe(true);
      });
      it('leaves the 1 px ring of every frame transparent and alpha inside the shape', () => {
        const a = c.paint();
        const fw = a.width / c.frames;
        for (let f = 0; f < c.frames; f++)
          for (let y = 0; y < a.height; y++)
            for (let x = 0; x < fw; x++) {
              const ring = x === 0 || y === 0 || x === fw - 1 || y === a.height - 1;
              if (ring) expect(alphaAt(a, f * fw + x, y)).toBe(0);
            }
        // each frame has some real coverage
        for (let f = 0; f < c.frames; f++) {
          const fr = frameOf(a, c.frames, f);
          expect(fr.some((v, i) => i % 4 === 3 && v > 100)).toBe(true);
        }
      });
      if (c.frames > 1)
        it('has distinct frames', () => {
          const a = c.paint();
          for (let i = 0; i < c.frames; i++)
            for (let j = i + 1; j < c.frames; j++) expect(frameOf(a, c.frames, i)).not.toEqual(frameOf(a, c.frames, j));
        });
    });
  }

  it('prints are darker than the snow, foam is light', () => {
    expect(meanRgb(paintPrints())).toBeLessThan(0xe0);
    expect(meanRgb(paintFoam())).toBeGreaterThan(0xd8);
  });

  it('stays far under the texture budget', () => {
    const expected = Object.values(cases).reduce((n, c) => n + c.w * c.h * ART_SCALE * ART_SCALE * c.frames * 4, 0);
    expect(trailArtBytes()).toBe(expected);
    expect(trailArtBytes()).toBeLessThan(64 * 1024);
  });
});

import { describe, expect, it } from 'vitest';
import { ART_SCALE } from './canvas';
import { LEAF_FRAMES, LEAF_KEY, LEAF_WORLD, leafArtBytes, paintLeaves } from './leafArt';

const frameW = LEAF_WORLD.w * ART_SCALE;
const frameH = LEAF_WORLD.h * ART_SCALE;
const alpha = (p: { width: number; data: Uint8ClampedArray }, x: number, y: number): number => p.data[(y * p.width + x) * 4 + 3] ?? 0;

describe('leaf art', () => {
  const p = paintLeaves();

  it('key carries the wind_ prefix the perf tally counts', () => {
    expect(LEAF_KEY).toBe('wind_leaves');
    expect(LEAF_FRAMES).toBe(4);
    expect(LEAF_WORLD).toEqual({ w: 6, h: 4 });
  });

  it('is deterministic and sized frames × 6 × ART_SCALE by 4 × ART_SCALE', () => {
    expect(p.width).toBe(LEAF_FRAMES * 6 * ART_SCALE);
    expect(p.height).toBe(4 * ART_SCALE);
    expect(Array.from(paintLeaves().data)).toEqual(Array.from(p.data));
  });

  it('every frame is non-empty with a transparent outer ring (no bleed into the neighbour frame)', () => {
    for (let f = 0; f < LEAF_FRAMES; f++) {
      const x0 = f * frameW;
      let inside = 0;
      for (let y = 0; y < frameH; y++)
        for (let x = 0; x < frameW; x++) {
          const a = alpha(p, x0 + x, y);
          if (x === 0 || y === 0 || x === frameW - 1 || y === frameH - 1) expect(a).toBe(0);
          else inside += a;
        }
      expect(inside).toBeGreaterThan(0);
    }
  });

  it('frames differ', () => {
    const frame = (f: number): string => {
      const out: number[] = [];
      for (let y = 0; y < frameH; y++) for (let x = 0; x < frameW; x++) out.push(...p.data.subarray((y * p.width + f * frameW + x) * 4, (y * p.width + f * frameW + x) * 4 + 4));
      return out.join(',');
    };
    const all = new Set(Array.from({ length: LEAF_FRAMES }, (_, f) => frame(f)));
    expect(all.size).toBe(LEAF_FRAMES);
  });

  it('is a light, neutral yellow so the tints colour it', () => {
    let r = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < p.data.length; i += 4) {
      if ((p.data[i + 3] ?? 0) < 128) continue;
      r += p.data[i] ?? 0;
      b += p.data[i + 2] ?? 0;
      n++;
    }
    expect(r / n).toBeGreaterThan(180);
    expect(b / n).toBeLessThan(r / n);
  });

  it('is tiny', () => {
    expect(leafArtBytes()).toBeLessThan(16 * 1024);
  });
});

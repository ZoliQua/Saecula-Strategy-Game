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
    expect(LEAF_WORLD).toEqual({ w: 11, h: 7 });
  });

  it('is deterministic and sized frames × 6 × ART_SCALE by 4 × ART_SCALE', () => {
    expect(p.width).toBe(LEAF_FRAMES * 11 * ART_SCALE);
    expect(p.height).toBe(7 * ART_SCALE);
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

  const lum = (i: number): number => 0.299 * (p.data[i] ?? 0) + 0.587 * (p.data[i + 1] ?? 0) + 0.114 * (p.data[i + 2] ?? 0);
  /** Opaque pixels split into rim (an uncovered 4-neighbour) and body. */
  const split = (): { rim: number[]; body: number[] } => {
    const rim: number[] = [];
    const body: number[] = [];
    for (let y = 0; y < p.height; y++)
      for (let x = 0; x < p.width; x++) {
        if (alpha(p, x, y) < 200) continue;
        const open = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => alpha(p, a ?? 0, b ?? 0) < 128);
        (open ? rim : body).push((y * p.width + x) * 4);
      }
    return { rim, body };
  };

  it('the body is a light, neutral yellow so the tints colour it', () => {
    const { body } = split();
    expect(body.length).toBeGreaterThan(100);
    let r = 0;
    let b = 0;
    for (const i of body) {
      r += p.data[i] ?? 0;
      b += p.data[i + 2] ?? 0;
    }
    expect(r / body.length).toBeGreaterThan(180);
    expect(b / body.length).toBeLessThan(r / body.length);
  });

  it('has a dark rim (≤ 45 % of the body luminance) on the outline', () => {
    const { rim, body } = split();
    expect(rim.length).toBeGreaterThan(40);
    const mean = (xs: number[]): number => xs.reduce((s, i) => s + lum(i), 0) / xs.length;
    expect(mean(rim)).toBeLessThan(0.45 * mean(body));
  });

  it('is tiny', () => {
    expect(leafArtBytes()).toBeLessThan(16 * 1024);
  });
});

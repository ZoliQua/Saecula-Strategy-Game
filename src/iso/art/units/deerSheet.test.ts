import { describe, expect, it } from 'vitest';
import { PAINTED_HEADINGS } from './layout';
import {
  DEER_ANIMS,
  DEER_FRAME_COUNT,
  DEER_FRAMES,
  deerFrameContent,
  deerFrameIndex,
  deerGeometry,
  deerPaintOrder,
  deerSheetBytes,
  rasterizeDeerFrame,
} from './deerSheet';

/*
 * M38 deer sheet: one texture, stag and doe, 5 painted headings,
 * graze 2 + walk 6 + run 6 frames. Pure (no DOM).
 */

const alphaAt = (px: { albedo: Uint8ClampedArray }, w: number, x: number, y: number): number => px.albedo[(y * w + x) * 4 + 3] ?? 0;

/** Highest opaque row in the frame's logical box (smaller = higher). */
function topRow(k: number): number {
  const g = deerGeometry();
  const r = g.frames[k]!;
  const px = rasterizeDeerFrame(k);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (alphaAt(px, r.w, x, y) > 0) return y + r.oy;
  return Infinity;
}

describe('deer sheet', () => {
  it('has 140 frames in the documented layout', () => {
    expect(DEER_ANIMS).toEqual(['graze', 'walk', 'run']);
    expect(DEER_FRAMES).toEqual({ graze: 2, walk: 6, run: 6 });
    expect(DEER_FRAME_COUNT).toBe(140);
    expect(deerGeometry().frames).toHaveLength(140);
    expect(deerFrameIndex(true, 0, 'graze', 0)).toBe(0);
    expect(deerFrameIndex(true, 1, 'walk', 3)).toBe(14 + 2 + 3);
    expect(deerFrameIndex(false, 4, 'run', 5)).toBe(70 + 4 * 14 + 8 + 5);
  });

  it('deerFrameIndex is a bijection onto 0..139 and deerFrameContent inverts it', () => {
    const seen = new Set<number>();
    for (const stag of [true, false]) {
      for (let slot = 0; slot < PAINTED_HEADINGS.length; slot++) {
        for (const anim of DEER_ANIMS) {
          for (let i = 0; i < DEER_FRAMES[anim]; i++) {
            const k = deerFrameIndex(stag, slot, anim, i);
            expect(k).toBeGreaterThanOrEqual(0);
            expect(k).toBeLessThan(140);
            seen.add(k);
            expect(deerFrameContent(k)).toEqual({ stag, slot, anim, i });
          }
        }
      }
    }
    expect(seen.size).toBe(140);
  });

  it('paints graze 0 of every heading and variant first', () => {
    const order = deerPaintOrder();
    expect(new Set(order).size).toBe(140);
    const first = order.slice(0, 10).map(deerFrameContent);
    expect(first.every((c) => c.anim === 'graze' && c.i === 0)).toBe(true);
  });

  it('every frame paints, inside its packed rectangle with a clear 1 px ring', () => {
    const g = deerGeometry();
    for (let k = 0; k < 140; k++) {
      const r = g.frames[k]!;
      const px = rasterizeDeerFrame(k);
      let opaque = 0;
      let ring = 0;
      for (let y = 0; y < r.h; y++) {
        for (let x = 0; x < r.w; x++) {
          if (alphaAt(px, r.w, x, y) === 0) continue;
          opaque++;
          if (x === 0 || y === 0 || x === r.w - 1 || y === r.h - 1) ring++;
        }
      }
      expect(opaque, `frame ${k}`).toBeGreaterThan(0);
      expect(ring, `frame ${k} touches its edge`).toBe(0);
    }
  });

  it('rasterizes deterministically', () => {
    for (const k of [0, 17, 75, 139]) {
      const a = rasterizeDeerFrame(k).albedo.slice();
      const b = rasterizeDeerFrame(k).albedo.slice();
      expect(Buffer.from(b).equals(Buffer.from(a))).toBe(true);
    }
  });

  it('the stag wears antlers above the doe, and graze 1 lowers the head', () => {
    for (let slot = 0; slot < PAINTED_HEADINGS.length; slot++) {
      const stag = topRow(deerFrameIndex(true, slot, 'graze', 0));
      const doe = topRow(deerFrameIndex(false, slot, 'graze', 0));
      expect(stag, `slot ${slot}`).toBeLessThan(doe);
      for (const v of [true, false]) {
        expect(topRow(deerFrameIndex(v, slot, 'graze', 1)), `slot ${slot} ${v}`).toBeGreaterThan(topRow(deerFrameIndex(v, slot, 'graze', 0)));
      }
    }
  });

  it('keeps albedo + half normal + shadow under 1.6 MB', () => {
    const bytes = deerSheetBytes(deerGeometry());
    if (process.env['PRINT_ART_HASHES']) console.log('deer sheet', deerGeometry().width, deerGeometry().height, bytes);
    expect(bytes).toBeLessThan(1.6e6);
  });
});

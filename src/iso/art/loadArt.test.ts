import { describe, expect, it } from 'vitest';
import { LOADS } from '../../config/visualCarry';
import { LOAD_FRAMES, loadFrame, type LoadKind, type LoadView } from '../../game/loads';
import { ART_SCALE } from './canvas';
import { LOAD_CELL, loadArtBytes, paintLoads } from './loadArt';

const KINDS: readonly LoadKind[] = ['wood', 'gold', 'berries', 'grain', 'fish'];
const VIEWS: readonly LoadView[] = ['across', 'along'];

const p = paintLoads();
const { w, h } = LOAD_CELL;

/** Walks every pixel of cell `f`, giving local (x, y) and the RGBA index. */
function eachPixel(f: number, fn: (x: number, y: number, i: number) => void): void {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fn(x, y, (y * p.width + f * w + x) * 4);
}
const opaque = (f: number): number => {
  let n = 0;
  eachPixel(f, (_x, _y, i) => {
    if ((p.data[i + 3] ?? 0) > 127) n++;
  });
  return n;
};
const count = (f: number, test: (r: number, g: number, b: number) => boolean): number => {
  let n = 0;
  eachPixel(f, (_x, _y, i) => {
    if ((p.data[i + 3] ?? 0) > 127 && test(p.data[i] ?? 0, p.data[i + 1] ?? 0, p.data[i + 2] ?? 0)) n++;
  });
  return n;
};
const framesOf = (kind: LoadKind): number[] =>
  VIEWS.flatMap((v) => [loadFrame(kind, 'small', v), loadFrame(kind, 'big', v)]);

describe('load art', () => {
  it('cell is LOADS.cell at ART_SCALE (32 × 28)', () => {
    expect(LOAD_CELL).toEqual({
      w: LOADS.cell.w * ART_SCALE,
      h: LOADS.cell.h * ART_SCALE,
    });
    expect(LOAD_CELL).toEqual({ w: 32, h: 28 });
  });

  it('is deterministic and sized LOAD_CELL.w × LOAD_FRAMES by LOAD_CELL.h', () => {
    expect(p.width).toBe(w * LOAD_FRAMES);
    expect(p.height).toBe(h);
    expect(Array.from(paintLoads().data)).toEqual(Array.from(p.data));
  });

  it('every cell is non-empty and keeps a transparent 1 px ring', () => {
    for (let f = 0; f < LOAD_FRAMES; f++) {
      let inside = 0;
      eachPixel(f, (x, y, i) => {
        const a = p.data[i + 3] ?? 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) expect(a, `cell ${f} ring at ${x},${y}`).toBe(0);
        else inside += a;
      });
      expect(inside, `cell ${f}`).toBeGreaterThan(0);
    }
  });

  it('the 20 cells differ pairwise', () => {
    const cell = (f: number): string => {
      const out: number[] = [];
      eachPixel(f, (_x, _y, i) => out.push(p.data[i] ?? 0, p.data[i + 1] ?? 0, p.data[i + 2] ?? 0, p.data[i + 3] ?? 0));
      return out.join(',');
    };
    const seen = new Set<string>();
    for (let f = 0; f < LOAD_FRAMES; f++) seen.add(cell(f));
    expect(seen.size).toBe(LOAD_FRAMES);
  });

  it('every big cell covers more than its small twin', () => {
    for (const k of KINDS)
      for (const v of VIEWS)
        expect(opaque(loadFrame(k, 'big', v)), `${k} ${v}`).toBeGreaterThan(opaque(loadFrame(k, 'small', v)));
  });

  it('gold glints, grain is yellower than berries, berries redder than grain', () => {
    const glint = (r: number, g: number, b: number): boolean => r > 240 && g > 210 && b < 170;
    for (const f of framesOf('gold')) expect(count(f, glint), `gold cell ${f}`).toBeGreaterThan(0);
    const yellow = (r: number, g: number, b: number): boolean => r > 170 && g > 130 && b < 100 && r - b > 100;
    const red = (r: number, g: number, b: number): boolean => r > 120 && r > g * 2 && r > b * 1.5;
    for (const v of VIEWS)
      for (const s of ['small', 'big'] as const) {
        const grain = loadFrame('grain', s, v);
        const berries = loadFrame('berries', s, v);
        expect(count(grain, yellow), `${s} ${v} yellow`).toBeGreaterThan(count(berries, yellow));
        expect(count(berries, red), `${s} ${v} red`).toBeGreaterThan(count(grain, red));
      }
  });

  it('stays within the texture budget (strip + half normal map)', () => {
    expect(loadArtBytes()).toBeLessThanOrEqual(0.25 * 1048576);
    expect(loadArtBytes()).toBeLessThan(96 * 1024);
  });
});

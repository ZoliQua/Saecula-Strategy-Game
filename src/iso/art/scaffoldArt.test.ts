import { describe, expect, it } from 'vitest';
import { SCAFFOLD } from '../../config/visual';
import { ART_SCALE, BUILDING_BOTTOM_PAD } from './canvas';
import { ScaffoldJob, scaffoldPixels } from './scaffoldArt';
import { N_UP } from './lighting/viewSpace';
import type { AlphaImage } from './snowOverlayArt';

const SCALE = 0.5;
const K = ART_SCALE * SCALE;
const R = Math.round(SCAFFOLD.overhangPx * K);

/** A building-like silhouette at overlay size: an iso box (walls up `wall` px) with a pitched top. */
function box(w: number, h: number, wall: number, roof: number): AlphaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  const cx = w / 2;
  const gy = (h / SCALE - BUILDING_BOTTOM_PAD) * SCALE;
  for (let x = 0; x < w; x++) {
    const d = Math.abs(x - cx);
    if (d > w / 2 - 2) continue;
    const bottom = gy - d / 2;
    const topY = bottom - wall - roof * (1 - d / (w / 2));
    for (let y = Math.max(0, Math.round(topY)); y <= Math.min(h - 1, Math.round(bottom)); y++) data[(y * w + x) * 4 + 3] = 255;
  }
  return { width: w, height: h, data };
}

const house = box(96, 110, 34, 30);
const tower = box(28, 150, 90, 20);

function topOf(img: AlphaImage): Int32Array {
  const top = new Int32Array(img.width).fill(-1);
  for (let x = 0; x < img.width; x++)
    for (let y = 0; y < img.height; y++)
      if ((img.data[(y * img.width + x) * 4 + 3] ?? 0) >= SCAFFOLD.alphaMin) {
        top[x] = y;
        break;
      }
  return top;
}

function opaque(px: Uint8ClampedArray, w: number, x: number, y: number): boolean {
  return (px[(y * w + x) * 4 + 3] ?? 0) > 0;
}

describe('scaffoldArt', () => {
  it('is deterministic and the size of the alpha image', () => {
    const a = scaffoldPixels(house, 3, SCALE, 7);
    expect(a.length).toBe(house.width * house.height * 4);
    expect(scaffoldPixels(house, 3, SCALE, 7)).toEqual(a);
  });

  it('stays within the overhang above each column and inside the grown silhouette', () => {
    for (const img of [house, tower]) {
      const px = scaffoldPixels(img, 3, SCALE);
      const top = topOf(img);
      for (let y = 0; y < img.height; y++)
        for (let x = 0; x < img.width; x++) {
          if (!opaque(px, img.width, x, y)) continue;
          expect(top[x]).toBeGreaterThanOrEqual(0);
          expect(y).toBeGreaterThanOrEqual(top[x]! - R);
          let near = false;
          for (let dy = -R; dy <= R && !near; dy++)
            for (let dx = -R; dx <= R && !near; dx++) {
              const xx = x + dx;
              const yy = y + dy;
              if (xx >= 0 && yy >= 0 && xx < img.width && yy < img.height && (img.data[(yy * img.width + xx) * 4 + 3] ?? 0) >= SCAFFOLD.alphaMin) near = true;
            }
          expect(near).toBe(true);
        }
    }
  });

  it('stands poles taller than half the silhouette', () => {
    const img = house;
    const px = scaffoldPixels(img, 3, SCALE);
    const top = topOf(img);
    const silH = img.height - Math.min(...[...top].filter((t) => t >= 0));
    let tall = 0;
    for (let x = 0; x < img.width; x++) {
      let run = 0;
      let best = 0;
      for (let y = 0; y < img.height; y++) {
        run = opaque(px, img.width, x, y) ? run + 1 : 0;
        best = Math.max(best, run);
      }
      if (best > silH / 2) tall++;
    }
    expect(tall).toBeGreaterThanOrEqual(Math.floor(img.width / (SCAFFOLD.poleEveryPx * K)));
  });

  it('lays ledgers at the ledger spacing on the front corner column', () => {
    const img = house;
    const px = scaffoldPixels(img, 3, SCALE);
    const cx = img.width / 2;
    const gy = (img.height / SCALE - BUILDING_BOTTOM_PAD) * SCALE;
    const x = Math.round(cx) + 3; // off the front pole
    const g = gy - Math.abs(x - cx) / 2;
    for (const j of [1, 2]) expect(opaque(px, img.width, x, Math.round(g - j * SCAFFOLD.ledgerEveryPx * K))).toBe(true);
  });

  it('draws a ladder for a wide footprint only', () => {
    const img = house;
    const x = Math.round(img.width / 2 - (SCAFFOLD.poleEveryPx * K) / 2);
    const count = (px: Uint8ClampedArray) => {
      let n = 0;
      for (let y = 0; y < img.height; y++) if (opaque(px, img.width, x - 1, y)) n++;
      return n;
    };
    expect(count(scaffoldPixels(img, 3, SCALE))).toBeGreaterThan(count(scaffoldPixels(img, 1, SCALE)) + 5);
  });

  it('paints the same pixels one unit per call', () => {
    const job = new ScaffoldJob(house, 3, SCALE, 3);
    let calls = 0;
    for (;;) {
      let once = true;
      const more = () => {
        const a = once;
        once = false;
        return a;
      };
      calls++;
      if (job.step(more)) break;
      expect(calls).toBeLessThan(500);
    }
    expect(calls).toBeGreaterThan(5);
    expect(job.pixels()).toEqual(scaffoldPixels(house, 3, SCALE, 3));
  });

  it('stops at the eave of a logged roof face, leaving the roof clear', () => {
    const img = house;
    const cx = img.width / 2;
    const gy = (img.height / SCALE - BUILDING_BOTTOM_PAD) * SCALE;
    // A roof over the whole width from 34 px above each ground edge up (overlay px), logged in texture px.
    const eaveAt = (x: number) => gy - Math.abs(x - cx) / 2 - 34;
    const pts = [[0, eaveAt(0)], [cx, eaveAt(cx)], [img.width, eaveAt(img.width)], [img.width, 0], [0, 0]].map(([x, y]) => [x! / SCALE, y! / SCALE] as const);
    const px = scaffoldPixels(img, 3, SCALE, 0, [{ pts, n: N_UP }]);
    let below = 0;
    for (let x = 2; x < img.width - 2; x++)
      for (let y = 0; y < img.height; y++) {
        if (!opaque(px, img.width, x, y)) continue;
        expect(y).toBeGreaterThanOrEqual(Math.floor(eaveAt(x + 0.5)) - R - 1);
        below++;
      }
    expect(below).toBeGreaterThan(100);
    // Without the log the poles climb the roof.
    const bare = scaffoldPixels(img, 3, SCALE, 0);
    let above = 0;
    for (let x = 2; x < img.width - 2; x++) for (let y = 0; y < eaveAt(x) - R - 2; y++) if (opaque(bare, img.width, x, y)) above++;
    expect(above).toBeGreaterThan(0);
  });

  it('skips a low plinth face: the poles still reach the main eave', () => {
    const img = house;
    const cx = img.width / 2;
    const gy = (img.height / SCALE - BUILDING_BOTTOM_PAD) * SCALE;
    const g = (x: number) => gy - Math.abs(x - cx) / 2;
    const eaveAt = (x: number) => g(x) - 34;
    const toTex = (p: number[][]) => p.map(([x, y]) => [x! / SCALE, y! / SCALE] as const);
    const roof = toTex([[0, eaveAt(0)], [cx, eaveAt(cx)], [img.width, eaveAt(img.width)], [img.width, 0], [0, 0]]);
    // A wide, low step 5 px above the ground line, larger than the roof.
    const plinth = toTex([[0, g(0) - 5], [cx, g(cx) - 5], [img.width, g(img.width) - 5], [img.width, 0], [0, 0]]);
    const px = scaffoldPixels(img, 3, SCALE, 0, [{ pts: plinth, n: N_UP }, { pts: roof, n: N_UP }]);
    let high = 0;
    for (let x = 2; x < img.width - 2; x++)
      for (let y = 0; y < img.height; y++) {
        if (!opaque(px, img.width, x, y)) continue;
        expect(y).toBeGreaterThanOrEqual(Math.floor(eaveAt(x + 0.5)) - R - 1);
        if (y < eaveAt(x) + 6) high++;
      }
    expect(high).toBeGreaterThan(10);
  });

  it('gives transparent pixels for an empty image', () => {
    const empty = { width: 40, height: 60, data: new Uint8ClampedArray(40 * 60 * 4) };
    expect(scaffoldPixels(empty, 3, SCALE).every((v) => v === 0)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import type { RoofPolygon } from './lighting/roofFaces';
import { slopeNormal, N_LEFT, N_UP } from './lighting/viewSpace';
import { SnowOverlayJob, snowOverlayPixels, snowOverlaySize, type AlphaImage } from './snowOverlayArt';

const W = 40;
const H = 30;

/** Overlay-size alpha: opaque where `solid(x, y)`. */
function alpha(solid: (x: number, y: number) => boolean): AlphaImage {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid(x, y)) data[(y * W + x) * 4 + 3] = 255;
  return { width: W, height: H, data };
}

const full = alpha(() => true);
/** A flat roof top, source px (the overlay is half size): overlay rect x 10..30, y 5..20. */
const flat: RoofPolygon = { pts: [[20, 10], [60, 10], [60, 40], [20, 40]], n: N_UP };

function opaque(px: Uint8ClampedArray, x: number, y: number): boolean {
  return (px[(y * W + x) * 4 + 3] ?? 0) > 0;
}

describe('snowOverlayPixels', () => {
  it('paints only inside both the source alpha and a snow-holding face', () => {
    const leftHalf = alpha((x) => x < 20);
    const px = snowOverlayPixels(leftHalf, [flat], 0.5)!;
    let inside = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const inFace = x >= 10 && x < 30 && y >= 5 && y < 20;
        if (!inFace || x >= 20) expect(opaque(px, x, y), `${x},${y}`).toBe(false);
        else if (opaque(px, x, y)) inside++;
      }
    }
    // A flat face is a full blanket.
    expect(inside).toBe(10 * 15);
  });

  it('hides snow under a later face, as the roof albedo is hidden', () => {
    const chimney: RoofPolygon = { pts: [[40, 10], [50, 10], [50, 40], [40, 40]], n: N_LEFT };
    const px = snowOverlayPixels(full, [flat, chimney], 0.5)!;
    for (let y = 5; y < 20; y++) for (let x = 20; x < 25; x++) expect(opaque(px, x, y)).toBe(false);
    expect(opaque(px, 12, 10)).toBe(true);
  });

  it('a curved cover or stroke hides it too', () => {
    const dome: RoofPolygon = { pts: [[22, 12], [30, 12], [30, 20], [22, 20]], n: null };
    const pole: RoofPolygon = { pts: [[50, 12], [50, 38]], n: null, stroke: 6 };
    const px = snowOverlayPixels(full, [flat, dome, pole], 0.5)!;
    expect(opaque(px, 12, 7)).toBe(false);
    expect(opaque(px, 25, 12)).toBe(false);
    expect(opaque(px, 18, 15)).toBe(true);
  });

  it('is deterministic for a seed, and the seed varies the patches on a steep slope', () => {
    const steep: RoofPolygon = { pts: [[0, 0], [80, 0], [80, 60], [0, 60]], n: slopeNormal(0, 1, 30, 60) };
    const a = snowOverlayPixels(full, [steep], 0.5, 3)!;
    const b = snowOverlayPixels(full, [steep], 0.5, 3)!;
    expect(Array.from(a)).toEqual(Array.from(b));
    const c = snowOverlayPixels(full, [steep], 0.5, 4)!;
    expect(Array.from(a)).not.toEqual(Array.from(c));
    // Patchy: some of the slope shows through.
    let holes = 0;
    for (let i = 3; i < a.length; i += 4) if ((a[i] ?? 0) < 255) holes++;
    expect(holes).toBeGreaterThan(0);
  });

  it('is null when no face holds snow', () => {
    expect(snowOverlayPixels(full, [], 0.5)).toBeNull();
    expect(snowOverlayPixels(full, [{ pts: flat.pts, n: N_LEFT }], 0.5)).toBeNull();
    expect(snowOverlayPixels(full, [{ pts: flat.pts, n: null }], 0.5)).toBeNull();
  });
});

describe('SnowOverlayJob', () => {
  it('paints the same pixels one unit at a time as in one go', () => {
    const steep: RoofPolygon = { pts: [[0, 0], [80, 0], [80, 60], [0, 60]], n: slopeNormal(0, 1, 30, 60) };
    const roofs = [steep, flat, { pts: [[50, 12], [50, 38]], n: null, stroke: 6 } as RoofPolygon];
    const job = new SnowOverlayJob(full, roofs, 0.5, 9);
    let steps = 0;
    while (!job.step(() => false)) steps++;
    // One unit per face, the luminance pass, then one per row.
    expect(steps + 1).toBe(roofs.length + 1 + H);
    expect(Array.from(job.pixels())).toEqual(Array.from(snowOverlayPixels(full, roofs, 0.5, 9)!));
  });
});

describe('snowOverlaySize', () => {
  it('is the source size × scale, rounded up', () => {
    expect(snowOverlaySize(101, 60, 0.5)).toEqual({ w: 51, h: 30 });
    expect(snowOverlaySize(1, 1, 0.5)).toEqual({ w: 1, h: 1 });
  });
});

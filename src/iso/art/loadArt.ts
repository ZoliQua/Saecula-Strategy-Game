import type Phaser from 'phaser';
import { LOADS } from '../../config/visualCarry';
import { LOAD_FRAMES, loadFrame, type LoadKind, type LoadSize, type LoadView } from '../../game/loads';
import { registerStrip } from './canvas';
import { attachNormalMap, halfNormalCanvas } from './lighting/litTextures';
import { normalMapFor, UNIT_DERIVE } from './lighting/normalLayer';
import { cellPainter, LOAD_CELL, type Paint } from './loadPainters';
import { toCanvas, type Pixels } from './weatherArt';

/**
 * M42 — the carried-load strip: a log bundle, a gold sack, berry and grain
 * baskets and a fish heap, each small and big, in two views. Painted at
 * ART_SCALE (4×4 supersampled, straight alpha) with the units' dark rim and a
 * baked upper-left light; lit in play through a half-size normal map.
 */

export { LOAD_CELL };

const KINDS: readonly LoadKind[] = ['wood', 'gold', 'berries', 'grain', 'fish'];
const SIZES: readonly LoadSize[] = ['small', 'big'];
const VIEWS: readonly LoadView[] = ['across', 'along'];

/** The units' outline colour and strength (raster.ts). */
const RIM = [30, 20, 12] as const;
const RIM_ALPHA = 0.9;
const SS = 4;

/** Paints one cell into `data` at column `f`: 4×4 supersampled, then the dark rim. */
function paintCell(data: Uint8ClampedArray, width: number, f: number, p: Paint): void {
  const { w, h } = LOAD_CELL;
  const cov = new Float32Array(w * h);
  const col = new Float32Array(w * h * 3);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      let n = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = p(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
          if (c === null) continue;
          n++;
          r += (c >> 16) & 0xff;
          g += (c >> 8) & 0xff;
          b += c & 0xff;
        }
      if (n === 0) continue;
      const o = y * w + x;
      cov[o] = n / (SS * SS);
      col[o * 3] = r / n;
      col[o * 3 + 1] = g / n;
      col[o * 3 + 2] = b / n;
    }
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const o = y * w + x;
      const a0 = cov[o] ?? 0;
      let grown = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const wgt = dx !== 0 && dy !== 0 ? 0.8 : 1;
          grown = Math.max(grown, (cov[(y + dy) * w + x + dx] ?? 0) * wgt);
        }
      const line = Math.max(0, grown - a0) * RIM_ALPHA;
      const a = a0 + line * (1 - a0);
      if (a <= 0) continue;
      const i = (y * width + f * w + x) * 4;
      for (let k = 0; k < 3; k++)
        data[i + k] = Math.round(((col[o * 3 + k] ?? 0) * a0 + (RIM[k] ?? 0) * line * (1 - a0)) / a);
      data[i + 3] = Math.round(a * 255);
    }
}

/** The load strip: LOAD_FRAMES cells in `loadFrame` order, each with a transparent 1 px ring. */
export function paintLoads(): Pixels {
  const width = LOAD_CELL.w * LOAD_FRAMES;
  const data = new Uint8ClampedArray(width * LOAD_CELL.h * 4);
  for (const kind of KINDS)
    for (const size of SIZES)
      for (const view of VIEWS) paintCell(data, width, loadFrame(kind, size, view), cellPainter(kind, size, view));
  return { width, height: LOAD_CELL.h, data };
}

/** RGBA bytes of the strip plus its half-size normal map. */
export function loadArtBytes(): number {
  const w = LOAD_CELL.w * LOAD_FRAMES;
  const h = LOAD_CELL.h;
  return w * h * 4 + Math.ceil(w / 2) * Math.ceil(h / 2) * 4;
}

/** Registers the load strip (with its half-size normal map) once per game; it stays for the next match. */
export function generateLoadArt(scene: Phaser.Scene): void {
  if (scene.textures.exists(LOADS.key)) return;
  const canvas = toCanvas(paintLoads());
  registerStrip(scene, LOADS.key, canvas, LOAD_CELL.w, LOAD_FRAMES);
  const n = normalMapFor(canvas, null, UNIT_DERIVE);
  attachNormalMap(scene, LOADS.key, n && halfNormalCanvas(n, canvas));
}

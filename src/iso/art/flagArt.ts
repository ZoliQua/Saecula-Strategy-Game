import type Phaser from 'phaser';
import { FLAGS } from '../../config/visual';
import { ART_SCALE, BUILDING_BOTTOM_PAD, registerCanvas, type Ctx } from './canvas';
import { paintFlagCloth } from './isoProps';
import { attachNormalMap } from './lighting/litTextures';
import { FOLIAGE_DERIVE, normalMapFor, type FlagAnchor } from './lighting/normalLayer';
import { toCanvas, type Pixels } from './weatherArt';

/**
 * M41 waving flag cloth: a neutral white strip (row 0 big, row 1 small ×
 * FLAGS.frames columns) tinted with the owner's colour at run time, so one
 * texture serves every team. Each frame is the baked cloth's outline
 * (isoProps.paintFlagCloth) with a travelling wave, flat at the pole and
 * growing to the free end; texture px are art px (ART_SCALE per world px).
 */

/** One strip cell, texture px (both rows use the big cell). */
export const flagCell = { w: FLAGS.big.w + 4, h: FLAGS.big.h + 6 } as const;

type Pt = readonly [number, number];

/** Numeric texture frame of a row (0 big, 1 small) and wave frame. */
export function flagFrame(row: 0 | 1, frame: number): number {
  return row * FLAGS.frames + frame;
}

function quad(a: Pt, c: Pt, b: Pt, n: number, out: Pt[]): void {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
}

/** The baked cloth outline relative to its hanging point (paintFlagCloth's path, shifted by (−1, −1)). */
function outline(fw: number, fh: number): Pt[] {
  const p0: Pt = [0, 0];
  const p1: Pt = [fw - 1, fh * 0.35 - 1];
  const p2: Pt = [fw * 0.82 - 1, fh * 0.6 - 1];
  const p3: Pt = [0, fh - 1];
  const pts: Pt[] = [p0];
  quad(p0, [fw * 0.5 - 1, -4], p1, 18, pts);
  pts.push(p2);
  quad(p2, [fw * 0.5 - 1, fh + 1], p3, 18, pts);
  return pts;
}

/** Wave displacement at a point `s` (0 pole .. 1 free end) of a cloth `fh` high, phase `phi`. */
function wave(s: number, fh: number, phi: number): { dy: number; dx: number; light: number } {
  const { ampPx, waves } = FLAGS.strip;
  const a = ampPx * (fh / FLAGS.big.h) * Math.pow(s, 1.3);
  const th = 2 * Math.PI * waves * s - phi;
  return { dy: a * Math.sin(th), dx: -0.3 * a * (1 + Math.cos(th)), light: Math.cos(th) };
}

function inside(poly: readonly Pt[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] ?? [0, 0];
    const [xj, yj] = poly[j] ?? [0, 0];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Paints the strip (4×4 supersampled, straight alpha); every cell keeps a 1 px transparent ring. */
export function paintFlagPixels(): Pixels {
  const { w: cw, h: ch } = flagCell;
  const width = cw * FLAGS.frames;
  const height = ch * 2;
  const data = new Uint8ClampedArray(width * height * 4);
  const hx = FLAGS.origin.x * cw;
  const hy = FLAGS.origin.y * ch;
  const ss = 4;
  const { crest, rim } = FLAGS.strip;
  for (let row = 0; row < 2; row++) {
    const { w: fw, h: fh } = row === 0 ? FLAGS.big : FLAGS.small;
    const base = outline(fw, fh);
    for (let f = 0; f < FLAGS.frames; f++) {
      const phi = (2 * Math.PI * f) / FLAGS.frames;
      const poly = base.map(([x, y]): Pt => {
        const w = wave(Math.min(1, Math.max(0, x / (fw - 1))), fh, phi);
        return [x + w.dx, y + w.dy];
      });
      const at = (x: number, y: number): boolean => inside(poly, x - hx, y - hy);
      for (let y = 1; y < ch - 1; y++)
        for (let x = 1; x < cw - 1; x++) {
          let hits = 0;
          for (let sy = 0; sy < ss; sy++)
            for (let sx = 0; sx < ss; sx++) if (at(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss)) hits++;
          if (hits === 0) continue;
          const cx = x + 0.5;
          const cy = y + 0.5;
          const s = Math.min(1, Math.max(0, (cx - hx) / (fw - 1)));
          const fold = Math.min(1, s * 2.5) * (1 - wave(s, fh, phi).light);
          let v = (255 + (0xa6 - 255) * s) * (1 - crest * fold);
          // A soft rim where a 4-neighbour centre falls outside: the cloth reads against roofs.
          if (!at(cx, cy) || !at(cx - 1, cy) || !at(cx + 1, cy) || !at(cx, cy - 1) || !at(cx, cy + 1)) v *= rim;
          const i = ((row * ch + y) * width + f * cw + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = Math.round(v);
          data[i + 3] = Math.round((hits / (ss * ss)) * 255);
        }
    }
  }
  return { width, height, data };
}

/** The strip as a canvas. */
export function paintFlagStrip(): HTMLCanvasElement {
  return toCanvas(paintFlagPixels());
}

/** Bytes the cloth texture takes (RGBA). */
export function flagArtBytes(): number {
  return flagCell.w * FLAGS.frames * flagCell.h * 2 * 4;
}

/** Registers the cloth strip (numeric frames, lit like the wall banner) once per game. */
export function generateFlagArt(scene: Phaser.Scene): void {
  if (scene.textures.exists(FLAGS.key)) return;
  const canvas = paintFlagStrip();
  registerCanvas(scene, FLAGS.key, canvas);
  const tex = scene.textures.get(FLAGS.key);
  for (const row of [0, 1] as const)
    for (let f = 0; f < FLAGS.frames; f++) tex.add(flagFrame(row, f), 0, f * flagCell.w, row * flagCell.h, flagCell.w, flagCell.h);
  attachNormalMap(scene, FLAGS.key, normalMapFor(canvas, null, FOLIAGE_DERIVE));
}

/** A cloth's hanging point in a (trimmed) building frame, texture px: the trim keeps the centre and the bottom. */
export function flagTexturePoint(frameW: number, frameH: number, a: FlagAnchor): readonly [number, number] {
  return [frameW / 2 + a.dx * ART_SCALE, frameH - BUILDING_BOTTOM_PAD + a.dy * ART_SCALE];
}

/** Paints the static (baked) cloth at each anchor of a building frame: HUD pictures keep their flags. */
export function stampFlagCloths(ctx: Ctx, frameW: number, frameH: number, anchors: readonly FlagAnchor[], team: number): void {
  for (const a of anchors) {
    const [x, y] = flagTexturePoint(frameW, frameH, a);
    // paintFlagCloth hangs the cloth at (x + 1, y − pole + 1); with pole 0 that is (x + 1, y + 1).
    paintFlagCloth(ctx, x - 1, y - 1, 0, team, a.big);
  }
}

import { UNIT_SHADOW_DOWNSCALE } from '../../../config/visual';
import { WILDLIFE } from '../../../config/visualWildlife';
import type { DeerAnim } from '../../../game/herd';
import { drawDeer } from './deer';
import { Figure } from './figure';
import { PAINTED_HEADINGS } from './layout';
import { primBounds } from './primitives';
import { FrameRaster, type ContactShadow, type FramePixels } from './raster';
import { headingBasis } from './rigMath';
import { shelfPack, type AnimBlock, type FrameRect } from './sheet';

/*
 * M38 deer sheet layout and rasterization (pure, no DOM). One sheet holds
 * both variants (0 = stag, 1 = doe): per variant 5 painted headings
 * (PAINTED_HEADINGS; the other 3 are mirrored), each graze 2 + walk 6 +
 * run 6 frames. Frames are packed per frame like the unit sheets.
 */

export const DEER_ANIMS = ['graze', 'walk', 'run'] as const satisfies readonly DeerAnim[];
export const DEER_FRAMES: Readonly<Record<DeerAnim, number>> = { graze: 2, walk: 6, run: 6 };
const OFFSETS: Readonly<Record<DeerAnim, number>> = { graze: 0, walk: 2, run: 8 };
/** Frames per heading row. */
export const DEER_PER_HEADING = 14;
const PER_VARIANT = PAINTED_HEADINGS.length * DEER_PER_HEADING;
export const DEER_FRAME_COUNT = 2 * PER_VARIANT;

/** Unit rig px → art px (rig.ts RIG_SCALE, 1.15) times the wildlife scale. */
const DEER_SIZE = 1.15 * WILDLIFE.scale;
/** Soft contact shadow under the deer, baked in the frames (art px). */
export const DEER_SHADOW: ContactShadow = { rx: 15, ry: 6.5, alpha: 0.34 };
/** Logical box margin and packed-rectangle margin, as in sheet.ts (+1 px: the rectangle's outer ring stays clear). */
const PAD = 4;
const RECT_PAD = 3;
const S = UNIT_SHADOW_DOWNSCALE;
const aligned = (n: number): number => Math.ceil(n / S) * S;
const alignedDown = (n: number): number => Math.floor(n / S) * S;

/** Frame number of stag/doe, heading row `slot`, animation frame `i` (clamped). */
export function deerFrameIndex(stag: boolean, slot: number, anim: DeerAnim, i: number): number {
  const k = Math.min(DEER_FRAMES[anim] - 1, Math.max(0, Math.floor(i)));
  return (stag ? 0 : PER_VARIANT) + slot * DEER_PER_HEADING + OFFSETS[anim] + k;
}

/** Inverse of deerFrameIndex. */
export function deerFrameContent(k: number): { stag: boolean; slot: number; anim: DeerAnim; i: number } {
  const stag = k < PER_VARIANT;
  const r = k % PER_VARIANT;
  const slot = Math.floor(r / DEER_PER_HEADING);
  const col = r % DEER_PER_HEADING;
  const anim: DeerAnim = col >= OFFSETS.run ? 'run' : col >= OFFSETS.walk ? 'walk' : 'graze';
  return { stag, slot, anim, i: col - OFFSETS[anim] };
}

/** Lazy painting order: graze 0 of every heading and variant (never invisible), then walking, grazing, running. */
export function deerPaintOrder(): number[] {
  const order: number[] = [];
  const push = (anim: DeerAnim, from: number, to: number) => {
    for (let i = from; i < to; i++) for (const stag of [true, false]) for (let s = 0; s < PAINTED_HEADINGS.length; s++) order.push(deerFrameIndex(stag, s, anim, i));
  };
  push('graze', 0, 1);
  push('walk', 0, DEER_FRAMES.walk);
  push('graze', 1, DEER_FRAMES.graze);
  push('run', 0, DEER_FRAMES.run);
  return order;
}

/** The posed deer of frame `k`. */
export function buildDeerFigure(k: number): Figure {
  const { stag, slot, anim, i } = deerFrameContent(k);
  const fig = new Figure(headingBasis(PAINTED_HEADINGS[slot] ?? 'SE'), DEER_SIZE);
  drawDeer(fig, stag, anim, i);
  return fig;
}

interface Extent {
  left: number;
  right: number;
  below: number;
  above: number;
}

function figureExtent(fig: Figure): Extent {
  let x0 = 0;
  let x1 = 0;
  let y0 = 0;
  let y1 = 0;
  for (const p of fig.prims) {
    const b = primBounds(p);
    x0 = Math.min(x0, b.x0);
    x1 = Math.max(x1, b.x1);
    y0 = Math.min(y0, b.y0);
    y1 = Math.max(y1, b.y1);
  }
  return { left: -x0, right: x1, below: -y0, above: y1 };
}

export interface DeerGeometry {
  readonly blocks: Readonly<Record<DeerAnim, AnimBlock>>;
  readonly frames: readonly FrameRect[];
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
}

let geometry: DeerGeometry | null = null;
/** Figure extents gathered so far (deerGeometryStep spreads the 140 figure builds over frames). */
const extents: Extent[] = [];

/** Shadow reach (art px) of the contact shadow's visible pixels (sheet.ts shadowReach). */
function shadowReach(s: ContactShadow): { x: number; y: number } {
  const r = Math.sqrt(Math.max(0, 1 - Math.sqrt(0.5 / (255 * s.alpha))));
  return { x: s.rx * r + 0.5, y: s.ry * r + 0.5 };
}

/**
 * Builds the geometry until `deadline` (performance.now()): the figure
 * extents of the next frames, then (once all 140 are known) the logical
 * boxes and the packing. Returns the geometry when done, else null (call
 * again). Building all 140 figures costs about 8 ms in Node, so the first
 * sighting spreads it (DeerArt).
 */
export function deerGeometryStep(deadline: number): DeerGeometry | null {
  if (geometry) return geometry;
  if (extents.length < DEER_FRAME_COUNT) {
    while (extents.length < DEER_FRAME_COUNT) {
      extents.push(figureExtent(buildDeerFigure(extents.length)));
      if (performance.now() >= deadline) return null;
    }
    // The packing (it tries many sheet widths, ~2 ms cold) gets a step of its own.
    if (deadline !== Infinity) return null;
  }
  geometry = packGeometry(extents);
  return geometry;
}

/** Logical boxes per animation (both variants, every heading) and each frame's packed rectangle (cached). */
export function deerGeometry(): DeerGeometry {
  return deerGeometryStep(Infinity) ?? packGeometry(extents);
}

function packGeometry(all: readonly Extent[]): DeerGeometry {
  const reach = shadowReach(DEER_SHADOW);
  const blocks = {} as Record<DeerAnim, AnimBlock>;
  for (const anim of DEER_ANIMS) {
    let half = DEER_SHADOW.rx;
    let above = 0;
    let below = DEER_SHADOW.ry;
    all.forEach((e, k) => {
      if (deerFrameContent(k).anim !== anim) return;
      half = Math.max(half, e.left, e.right);
      above = Math.max(above, e.above);
      below = Math.max(below, e.below);
    });
    const w = aligned(2 * Math.ceil(half + PAD));
    const feetY = Math.ceil(above + PAD);
    blocks[anim] = { w, h: aligned(feetY + Math.ceil(below + PAD)), feetY };
  }
  const boxes = all.map((e, k) => {
    const b = blocks[deerFrameContent(k).anim];
    const cx = b.w / 2;
    const x0 = Math.max(0, alignedDown(cx - Math.ceil(Math.max(e.left + RECT_PAD, reach.x + 1))));
    const x1 = Math.min(b.w, aligned(cx + Math.ceil(Math.max(e.right + RECT_PAD, reach.x + 1))));
    const y0 = Math.max(0, alignedDown(b.feetY - Math.ceil(Math.max(e.above + RECT_PAD, reach.y + 1))));
    const y1 = Math.min(b.h, aligned(b.feetY + Math.ceil(Math.max(e.below + RECT_PAD, reach.y + 1))));
    return { k, w: x1 - x0, h: y1 - y0, ox: x0, oy: y0 };
  });
  return { blocks, ...shelfPack(boxes), frameCount: DEER_FRAME_COUNT };
}

/** Logical box of frame `k` (what the sprite's size and origin refer to). */
export function deerFrameBox(k: number): AnimBlock {
  return deerGeometry().blocks[deerFrameContent(k).anim];
}

/** A raster of frame `k`'s packed size with its feet point placed (one raster per size, reused through `cache`). */
export function deerRaster(k: number, cache?: Map<string, FrameRaster>): FrameRaster {
  const r = deerGeometry().frames[k] ?? { x: 0, y: 0, w: S, h: S, ox: 0, oy: 0 };
  const b = deerFrameBox(k);
  const id = `${r.w}x${r.h}`;
  const raster = cache?.get(id) ?? new FrameRaster(r.w, r.h, 0, 0);
  cache?.set(id, raster);
  raster.setOrigin(b.w / 2 - r.ox, b.feetY - r.oy);
  return raster;
}

/** Rasterizes frame `k` into its packed rectangle (no DOM). */
export function rasterizeDeerFrame(k: number): FramePixels {
  const fig = buildDeerFigure(k);
  return deerRaster(k).paint(fig.prims, fig.mats.list, DEER_SHADOW);
}

/** GPU bytes of the sheet: albedo, half-size normal map, cast-shadow silhouette at 1 / UNIT_SHADOW_DOWNSCALE. */
export function deerSheetBytes(g: DeerGeometry): number {
  return g.width * g.height * 4 + (g.width / 2) * (g.height / 2) * 4 + (g.width / S) * (g.height / S) * 4;
}

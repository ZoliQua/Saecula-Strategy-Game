import type Phaser from 'phaser';
import type { PrintKind } from '../../game/tracks';
import type { WorkLook } from '../../game/workFx';
import { ART_SCALE, registerCanvas, registerStrip } from './canvas';
import { toCanvas, type Pixels } from './weatherArt';

/** Texture keys of the M39 trail art (the `trail_` prefix is what the perf tally counts). */
export const TRAIL_KEYS = {
  prints: 'trail_prints',
  foam: 'trail_foam',
  spray: 'trail_spray',
  bits: 'trail_bits',
} as const;

/**
 * World sizes (px at zoom 1) of one frame; painted at ART_SCALE, shown at
 * 1 / ART_SCALE like units and wildlife.
 */
export const TRAIL_WORLD = {
  prints: { w: 8, h: 4 },
  foam: { w: 22, h: 9 },
  spray: { w: 6, h: 6 },
  bits: { w: 4, h: 4 },
} as const;

/** Frame of each print kind in the prints strip. */
export const PRINT_FRAME: Record<PrintKind, number> = { foot: 0, hoof: 1, wheel: 2, deer: 3 };
/** Frame of each work particle in the bits strip (splash uses the spray texture). */
export const BIT_FRAME: Record<Exclude<WorkLook, 'splash'> | 'drop', number> = {
  wood: 0,
  stone: 1,
  leaf: 2,
  chaff: 3,
  drop: 4,
};

const PRINT_FRAMES = 4;
const BIT_FRAMES = 5;

/** One sample of a shape: colour 0xRRGGBB and coverage 0..1, or null for nothing. */
type Sample = { c: number; a: number } | null;
/** Shape function in frame-local texture px (x right, y down). */
type Shape = (frame: number, x: number, y: number) => Sample;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerpColor = (a: number, b: number, t: number): number => {
  const k = clamp01(t);
  const ch = (s: number): number => Math.round(((a >> s) & 0xff) * (1 - k) + ((b >> s) & 0xff) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** Deterministic hash noise in 0..1. */
function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Smooth value noise in 0..1. */
function vnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = hash(ix, iy, seed) * (1 - sx) + hash(ix + 1, iy, seed) * sx;
  const bot = hash(ix, iy + 1, seed) * (1 - sx) + hash(ix + 1, iy + 1, seed) * sx;
  return top * (1 - sy) + bot * sy;
}

/** Renders a strip of `frames` frames with 3×3 supersampling (straight alpha out). */
function render(frameW: number, frameH: number, frames: number, shape: Shape): Pixels {
  const width = frameW * frames;
  const data = new Uint8ClampedArray(width * frameH * 4);
  const ss = 3;
  for (let f = 0; f < frames; f++)
    for (let y = 0; y < frameH; y++)
      for (let x = 0; x < frameW; x++) {
        let a = 0;
        let r = 0;
        let g = 0;
        let b = 0;
        for (let sy = 0; sy < ss; sy++)
          for (let sx = 0; sx < ss; sx++) {
            const s = shape(f, x + (sx + 0.5) / ss, y + (sy + 0.5) / ss);
            if (!s || s.a <= 0) continue;
            a += s.a;
            r += ((s.c >> 16) & 0xff) * s.a;
            g += ((s.c >> 8) & 0xff) * s.a;
            b += (s.c & 0xff) * s.a;
          }
        if (a <= 0) continue;
        const i = (y * width + f * frameW + x) * 4;
        data[i] = Math.round(r / a);
        data[i + 1] = Math.round(g / a);
        data[i + 2] = Math.round(b / a);
        data[i + 3] = Math.round((a / (ss * ss)) * 255);
      }
  return { width, height: frameH, data };
}

const size = (k: keyof typeof TRAIL_WORLD): { w: number; h: number } => ({
  w: TRAIL_WORLD[k].w * ART_SCALE,
  h: TRAIL_WORLD[k].h * ART_SCALE,
});

// ---- prints: pressed-snow hollows, darker centre, lighter rim -------------------------------

const HOLLOW_RIM = 0xcfd9e6;
const HOLLOW_DEEP = 0x6f84a3;

/** Shades a hollow from its depth 0 (edge) .. 1 (centre). */
function hollow(depth: number, strength = 1): Sample {
  if (depth <= 0) return null;
  const rim = smooth(0, 0.3, depth);
  return {
    c: lerpColor(HOLLOW_RIM, HOLLOW_DEEP, smooth(0.15, 0.85, depth)),
    a: rim * (0.5 + 0.38 * smooth(0.2, 0.9, depth)) * strength,
  };
}
/** Depth inside an ellipse (cx, cy, rx, ry): 0 at the edge, 1 at the centre. */
const ellDepth = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): number =>
  1 - Math.hypot((x - cx) / rx, (y - cy) / ry);

/** Print strip: foot, hoof, wheel rut, deer — painted facing east; rotated at run time. */
export function paintPrints(): Pixels {
  const { w, h } = size('prints');
  const cy = h / 2;
  return render(w, h, PRINT_FRAMES, (f, x, y) => {
    switch (f) {
      case PRINT_FRAME.foot: {
        // A boot sole: wide forefoot, narrower heel, a faint arch.
        const fore = ellDepth(x, y, 10.4, cy, 3.8, 2.5);
        const heel = ellDepth(x, y, 5.2, cy + 0.1, 3.1, 2.0);
        const d = Math.max(fore, heel);
        const arch = Math.max(0, 0.18 - Math.abs(x - 7.8) * 0.06) * 0.4;
        return hollow(d - arch);
      }
      case PRINT_FRAME.hoof: {
        // A shod hoof: rounded U, open to the heel, with a bright frog notch.
        const d = ellDepth(x, y, 8.4, cy, 4.1, 2.9);
        const notch = ellDepth(x, y, 5.2, cy, 2.6, 1.3);
        return hollow(d - Math.max(0, notch) * 0.7);
      }
      case PRINT_FRAME.wheel: {
        // Short straight rut with tread ridges.
        const x0 = 3.6;
        const x1 = w - 3.6;
        const px = Math.min(x1, Math.max(x0, x));
        const r = 2.15;
        const d = 1 - Math.hypot(x - px, y - cy) / r;
        const tread = 0.9 + 0.1 * Math.cos(x * 1.9);
        return hollow(d * tread, 0.95);
      }
      default: {
        // Deer: split hoof, two small teardrops.
        const a = ellDepth(x, y, 6.2, cy - 1.15, 3.1, 1.15);
        const b = ellDepth(x, y, 6.6, cy + 1.25, 3.0, 1.15);
        const tip = ellDepth(x, y, 9.1, cy, 1.2, 1.2) * 0.7;
        return hollow(Math.max(a, b, tip));
      }
    }
  });
}

// ---- foam: a soft white streak with a broken edge -------------------------------------------

/** Bow-wake foam streak, painted facing east: pointed ends, ragged edge, bright core. */
export function paintFoam(): Pixels {
  const { w, h } = size('foam');
  const cy = h / 2;
  const half = (w - 6) / 2;
  return render(w, h, 1, (_f, x, y) => {
    const u = (x - w / 2) / half; // -1..1 along the streak
    if (Math.abs(u) >= 1) return null;
    const lens = Math.sqrt(1 - u * u); // lens profile
    const hh = (h / 2 - 3.3) * lens;
    const v = Math.abs(y - cy) / Math.max(hh, 0.001);
    const ragged = 0.55 + 0.9 * vnoise(x * 0.55, y * 0.9, 7) + 0.35 * vnoise(x * 1.7, y * 1.9, 11);
    const reach = v * ragged;
    if (reach >= 1.25 || v >= 1.1) return null;
    const core = smooth(1.25, 0.1, reach);
    // Tail fades so the streak thins out behind the boat.
    const fade = smooth(1, 0.2, u * 0.5 + 0.5 + 0.1) * 0.5 + 0.5;
    const bubble = vnoise(x * 1.3, y * 1.3, 3) > 0.74 ? 0.12 : 0;
    return { c: lerpColor(0xe2edf3, 0xffffff, core + bubble), a: core * 0.88 * fade };
  });
}

/** A round spray droplet with a bright core. */
export function paintSpray(): Pixels {
  const { w, h } = size('spray');
  return render(w, h, 1, (_f, x, y) => {
    const d = Math.hypot(x - w / 2, y - h / 2) / (w / 2 - 1.4);
    if (d >= 1) return null;
    const core = smooth(1, 0, d);
    const hl = Math.hypot(x - w / 2 + 1.1, y - h / 2 + 1.1) < 1.0 ? 0.5 : 0;
    return { c: lerpColor(0xbfdcf0, 0xffffff, core * 0.8 + hl), a: Math.min(1, core * 1.1) * 0.92 };
  });
}

// ---- bits: work particles -------------------------------------------------------------------

type Pt = readonly [number, number];
function inPoly(x: number, y: number, pts: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i] as Pt;
    const [xj, yj] = pts[j] as Pt;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const rot = (x: number, y: number, cx: number, cy: number, ang: number): Pt => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [(x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c];
};

/** Bit strip: wood chip, stone fleck, leaf, chaff, water drop (5 frames). */
export function paintBits(): Pixels {
  const { w, h } = size('bits');
  const cx = w / 2;
  const cy = h / 2;
  const STONE: readonly Pt[] = [
    [1.6, 3.2],
    [2.6, 1.7],
    [4.9, 1.9],
    [6.4, 3.6],
    [5.6, 5.9],
    [3.0, 6.3],
  ];
  return render(w, h, BIT_FRAMES, (f, x, y) => {
    switch (f) {
      case BIT_FRAME.wood: {
        // A mid-brown chip (a paler one read as white specks on grass),
        // slightly tilted, dark bark edge on one side.
        const [u, v] = rot(x, y, cx, cy, -0.5);
        if (Math.abs(u) > 2.6 || Math.abs(v) > 1.4) return null;
        const bark = v > 0.6;
        const grain = 0.5 + 0.5 * Math.sin(u * 5);
        return { c: bark ? 0x5e3f22 : lerpColor(0xc39a62, 0x9c7343, grain * 0.5 + (v + 1.4) * 0.15), a: 1 };
      }
      case BIT_FRAME.stone: {
        if (!inPoly(x, y, STONE)) return null;
        const lit = (y < 3.6 ? 0.55 : 0) + (x < 4 ? 0.2 : 0);
        return { c: lerpColor(0x6f6f74, 0xc4c4c8, lit), a: 1 };
      }
      case BIT_FRAME.leaf: {
        // Pointed ellipse leaf with a centre vein.
        const [u, v] = rot(x, y, cx, cy, 0.6);
        const t = u / 3.0;
        if (Math.abs(t) >= 1) return null;
        const halfH = 1.7 * (1 - Math.abs(t) ** 1.6);
        if (Math.abs(v) >= halfH) return null;
        const vein = Math.abs(v) < 0.28;
        return { c: vein ? 0xb9d98a : lerpColor(0x3f8a2a, 0x7cc044, (v + halfH) / (2 * halfH)), a: 1 };
      }
      case BIT_FRAME.chaff: {
        // A short straw fleck with a bright tip.
        const [u, v] = rot(x, y, cx, cy, -0.9);
        if (Math.abs(u) > 2.6 || Math.abs(v) > 0.8) return null;
        return { c: lerpColor(0xd9b445, 0xfbe9a0, smooth(0.4, 2.6, u)), a: 1 };
      }
      default: {
        // A teardrop: round belly, pointed top, a glint.
        const belly = Math.hypot(x - cx, y - cy - 0.6) < 2.1;
        const tip = inPoly(x, y, [
          [cx, 1.4],
          [cx - 1.7, cy + 0.2],
          [cx + 1.7, cy + 0.2],
        ]);
        if (!belly && !tip) return null;
        const glint = Math.hypot(x - cx + 0.8, y - cy - 0.9) < 0.7;
        return { c: glint ? 0xf3fbff : lerpColor(0x4f95cf, 0x9fd2f2, (y - 1) / (h - 2)), a: 0.95 };
      }
    }
  });
}

/** Bytes the four trail textures take (width × height × 4 each). */
export function trailArtBytes(): number {
  let sum = 0;
  for (const p of [paintPrints, paintFoam, paintSpray, paintBits]) {
    const px = p();
    sum += px.width * px.height * 4;
  }
  return sum;
}

/** Registers the trail textures once per game; they stay for the next match. */
export function generateTrailArt(scene: Phaser.Scene): void {
  const strip = (key: string, p: Pixels, frames: number): void => {
    if (scene.textures.exists(key)) return;
    registerStrip(scene, key, toCanvas(p), p.width / frames, frames);
  };
  strip(TRAIL_KEYS.prints, paintPrints(), PRINT_FRAMES);
  strip(TRAIL_KEYS.bits, paintBits(), BIT_FRAMES);
  if (!scene.textures.exists(TRAIL_KEYS.foam)) registerCanvas(scene, TRAIL_KEYS.foam, toCanvas(paintFoam()));
  if (!scene.textures.exists(TRAIL_KEYS.spray)) registerCanvas(scene, TRAIL_KEYS.spray, toCanvas(paintSpray()));
}

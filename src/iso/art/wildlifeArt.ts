import type Phaser from 'phaser';
import { ART_SCALE, registerCanvas, registerStrip } from './canvas';
import { toCanvas, type Pixels } from './weatherArt';

/** Texture keys of the wildlife frames (M38). */
export const WILDLIFE_KEYS = {
  crow: 'wildlife_crow',
  gull: 'wildlife_gull',
  fish: 'wildlife_fish',
  ring: 'wildlife_ring',
  drop: 'wildlife_drop',
  shadow: 'wildlife_shadow',
} as const;

/**
 * World sizes (px at zoom 1) of the wildlife art; textures are painted at
 * ART_SCALE like units and deer and shown at 1 / ART_SCALE.
 */
export const WILDLIFE_WORLD = {
  crow: { w: 20, h: 14 },
  gull: { w: 24, h: 14 },
  fish: { w: 16, h: 9 },
  ring: { w: 26, h: 13 },
  drop: { w: 4, h: 4 },
  shadow: { w: 18, h: 7 },
} as const;

/** The bird and fish shapes are drawn in these design units, then scaled to the texture. */
const BIRD_DESIGN = { w: 14, h: 10 } as const;
const FISH_DESIGN = { w: 12, h: 7 } as const;
const FRAMES = 4;
const tex = (k: keyof typeof WILDLIFE_WORLD): { w: number; h: number } => ({
  w: WILDLIFE_WORLD[k].w * ART_SCALE,
  h: WILDLIFE_WORLD[k].h * ART_SCALE,
});
/** Texture width of one bird frame. */
export function birdFrameWidth(kind: 'crow' | 'gull'): number {
  return tex(kind).w;
}
/** Where the wings join the body, in a frame. */
const SHOULDER = { front: [8.6, 5.6], back: [3.4, 5.6] } as const;
/** Wing-tip offsets from the shoulder per flap frame: up, rising, down, rising. */
const WING_TIPS: readonly (readonly [number, number])[] = [
  [-1, -5.1],
  [-3.4, -3],
  [-2.4, 3.1],
  [-3.4, 1.7],
];

type Pt = readonly [number, number];

function blank(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** Composites one colour over a pixel with coverage `a` (0..1), straight alpha. */
function blend(p: Pixels, x: number, y: number, color: number, a: number): void {
  if (a <= 0 || x < 0 || y < 0 || x >= p.width || y >= p.height) return;
  const i = (y * p.width + x) * 4;
  const da = (p.data[i + 3] ?? 0) / 255;
  const oa = a + da * (1 - a);
  const mix = (shift: number, at: number): number => {
    const src = (color >> shift) & 0xff;
    const dst = p.data[i + at] ?? 0;
    return oa > 0 ? (src * a + dst * da * (1 - a)) / oa : 0;
  };
  p.data[i] = mix(16, 0);
  p.data[i + 1] = mix(8, 1);
  p.data[i + 2] = mix(0, 2);
  p.data[i + 3] = Math.round(oa * 255);
}

/**
 * Fills a shape with 3×3 supersampling; colour may vary per pixel. The
 * inside test and shade work in design units: texture px / (kx, ky),
 * frame-local (`ox` is the frame's left edge in texture px).
 */
function fill(
  p: Pixels,
  ox: number,
  inside: (x: number, y: number) => boolean,
  shade: (x: number, y: number) => number,
  kx = 1,
  ky = 1,
  fw = p.width,
): void {
  const ss = 3;
  for (let y = 0; y < p.height; y++) {
    for (let x = ox; x < ox + fw; x++) {
      let hit = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) if (inside((x - ox + (sx + 0.5) / ss) / kx, (y + (sy + 0.5) / ss) / ky)) hit++;
      if (hit > 0) blend(p, x, y, shade((x - ox + 0.5) / kx, (y + 0.5) / ky), hit / (ss * ss));
    }
  }
}

const inTri = (px: number, py: number, a: Pt, b: Pt, c: Pt): boolean => {
  const d = (p1: Pt, p2: Pt): number => (px - p2[0]) * (p1[1] - p2[1]) - (p1[0] - p2[0]) * (py - p2[1]);
  const d1 = d(a, b);
  const d2 = d(b, c);
  const d3 = d(c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

function mixColor(a: number, b: number, t: number, dim = 1): number {
  const ch = (s: number): number => {
    const x = (a >> s) & 0xff;
    const y = (b >> s) & 0xff;
    return Math.round((x + (y - x) * Math.min(1, Math.max(0, t))) * dim);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

interface BirdColors {
  body: number;
  belly: number;
  wing: number;
  wingTip: number;
  beak: number;
}
const CROW: BirdColors = { body: 0x1b1c25, belly: 0x2b2d3a, wing: 0x2a2b36, wingTip: 0x101016, beak: 0x44444a };
const GULL: BirdColors = { body: 0xf3f3ee, belly: 0xffffff, wing: 0xe9ebeb, wingTip: 0x454a54, beak: 0xe8b23a };

function paintBirdFrame(p: Pixels, ox: number, frame: number, c: BirdColors, gull: boolean): void {
  const t = tex(gull ? 'gull' : 'crow');
  const kx = t.w / BIRD_DESIGN.w;
  const ky = t.h / BIRD_DESIGN.h;
  const f = (inside: (x: number, y: number) => boolean, shade: (x: number, y: number) => number): void =>
    fill(p, ox, inside, shade, kx, ky, t.w);
  const tip = WING_TIPS[frame] ?? WING_TIPS[0]!;
  const sf = SHOULDER.front;
  const sb = SHOULDER.back;
  const wing = (shiftX: number, shiftY: number, dim: number): void => {
    const mid: Pt = [(sf[0] + sb[0]) / 2 + shiftX, sf[1] + shiftY];
    const t: Pt = [mid[0] + tip[0] * (gull ? 1.1 : 1), mid[1] + tip[1]];
    // A blunt tip (two points) makes a broad wing rather than a spike.
    const t2: Pt = [t[0] + 2.2, t[1] + (tip[1] < 0 ? 0.9 : -0.9)];
    const a: Pt = [sf[0] + shiftX, sf[1] + shiftY];
    const b: Pt = [sb[0] + shiftX, sb[1] + shiftY];
    const span = Math.hypot(t[0] - mid[0], t[1] - mid[1]);
    f(
      (x, y) => inTri(x, y, a, b, t) || inTri(x, y, a, t, t2),
      (x, y) => {
        // 0 at the shoulder .. 1 at the tip: gull tips are grey, crow tips the deepest black.
        const along = Math.hypot(x - mid[0], y - mid[1]) / span;
        return gull ? mixColor(c.wing, c.wingTip, (along - 0.62) / 0.38, dim) : mixColor(c.wing, c.wingTip, along * 0.8, dim);
      },
    );
  };
  // Far wing (dimmer, a touch higher), tail, body, head, beak, eye, then the near wing on top.
  wing(1.8, -1.1, 0.68);
  f((x, y) => inTri(x, y, [4.2, 5.7], [1.2, 5.0], [1.6, 7.0]), () => (gull ? 0xd9dadb : c.wingTip));
  f((x, y) => inEllipse(x, y, 6.9, 6.0, 3.1, 1.45), (_x, y) => (y > 6.4 ? c.belly : c.body));
  f((x, y) => inEllipse(x, y, 10, 5.3, 1.25, 1.15), () => c.body);
  f((x, y) => inTri(x, y, [11, 5.0], [11, 5.65], [13.1, 5.45]), () => c.beak);
  f((x, y) => inEllipse(x, y, 10.3, 5.1, 0.45, 0.45), () => (gull ? 0x22252b : 0xe8e8ee));
  wing(0, 0.3, 1);
}

/** Four wing-flap frames side by side (up → rising → down → rising); the bird faces right. */
export function paintBirdStrip(kind: 'crow' | 'gull'): Pixels {
  const t = tex(kind);
  const p = blank(t.w * FRAMES, t.h);
  for (let f = 0; f < FRAMES; f++) paintBirdFrame(p, f * t.w, f, kind === 'crow' ? CROW : GULL, kind === 'gull');
  return p;
}

/** A small silver fish in mid-leap: dark back, bright belly, a forked tail and a dorsal fin. */
export function paintFish(): Pixels {
  const t = tex('fish');
  const p = blank(t.w, t.h);
  const kx = t.w / FISH_DESIGN.w;
  const ky = t.h / FISH_DESIGN.h;
  const f = (inside: (x: number, y: number) => boolean, shade: (x: number, y: number) => number): void => fill(p, 0, inside, shade, kx, ky);
  f((x, y) => inEllipse(x, y, 6.5, 3.5, 4.2, 1.7), (x, y) => (y > 3.9 ? 0xf4f8fb : x > 4 && x < 8 && y < 3.3 ? 0xdfe9ef : 0x8da3b2));
  f((x, y) => inTri(x, y, [3, 3.5], [0.3, 1.3], [0.3, 5.7]), () => 0x71889a);
  f((x, y) => inTri(x, y, [6, 2], [8, 2], [6.8, 0.6]), () => 0x6d8394);
  f((x, y) => inEllipse(x, y, 9.6, 3.2, 0.45, 0.45), () => 0x1d2a33);
  return p;
}

/** A flat white ripple ring (scaled and faded per jump). */
export function paintRing(): Pixels {
  const { w, h } = tex('ring');
  const p = blank(w, h);
  const e = (x: number, y: number): number => Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2));
  fill(p, 0, (x, y) => e(x, y) <= 0.98 && e(x, y) >= 0.72, (x, y) => mixColor(0xffffff, 0xcfe6f2, Math.abs(e(x, y) - 0.85) / 0.13));
  return p;
}

/** A tiny round splash droplet. */
export function paintDrop(): Pixels {
  const { w, h } = tex('drop');
  const p = blank(w, h);
  fill(p, 0, (x, y) => inEllipse(x, y, w / 2, h / 2, w * 0.36, h * 0.36), (x, y) => (x < w / 2 && y < h / 2 ? 0xffffff : 0xcfe6f2));
  return p;
}

/** A soft dark ellipse for the bird's shadow on the ground (alpha set at run time). */
export function paintBirdShadow(): Pixels {
  const { w, h } = tex('shadow');
  const p = blank(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const e = Math.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h / 2) / (h / 2));
      blend(p, x, y, 0x000000, Math.max(0, 1 - e * e));
    }
  return p;
}

/** Registers the wildlife textures once (bird strips as 4 frames). */
export function generateWildlifeArt(scene: Phaser.Scene): void {
  const once = (key: string, paint: () => Pixels): void => {
    if (!scene.textures.exists(key)) registerCanvas(scene, key, toCanvas(paint()));
  };
  for (const kind of ['crow', 'gull'] as const) {
    const key = WILDLIFE_KEYS[kind];
    if (!scene.textures.exists(key)) registerStrip(scene, key, toCanvas(paintBirdStrip(kind)), birdFrameWidth(kind), FRAMES);
  }
  once(WILDLIFE_KEYS.fish, paintFish);
  once(WILDLIFE_KEYS.ring, paintRing);
  once(WILDLIFE_KEYS.drop, paintDrop);
  once(WILDLIFE_KEYS.shadow, paintBirdShadow);
}

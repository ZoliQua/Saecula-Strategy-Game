import type Phaser from 'phaser';
import { registerCanvas, registerStrip } from './canvas';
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

const BIRD_W = 14;
const BIRD_H = 10;
const FRAMES = 4;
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

/** Fills a shape (inside test, frame-local coordinates) with 3×3 supersampling; colour may vary per pixel. */
function fill(p: Pixels, ox: number, inside: (x: number, y: number) => boolean, shade: (x: number, y: number) => number): void {
  const ss = 3;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      let hit = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) if (inside(x - ox + (sx + 0.5) / ss, y + (sy + 0.5) / ss)) hit++;
      if (hit > 0) blend(p, x, y, shade(x - ox + 0.5, y + 0.5), hit / (ss * ss));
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
const GULL: BirdColors = { body: 0xf3f3ee, belly: 0xffffff, wing: 0xe9ebeb, wingTip: 0x666b75, beak: 0xe8b23a };

function paintBirdFrame(p: Pixels, ox: number, frame: number, c: BirdColors, gull: boolean): void {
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
    fill(
      p,
      ox,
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
  fill(p, ox, (x, y) => inTri(x, y, [4.2, 5.7], [1.2, 5.0], [1.6, 7.0]), () => (gull ? 0xd9dadb : c.wingTip));
  fill(p, ox, (x, y) => inEllipse(x, y, 6.9, 6.0, 3.1, 1.45), (_x, y) => (y > 6.4 ? c.belly : c.body));
  fill(p, ox, (x, y) => inEllipse(x, y, 10, 5.3, 1.25, 1.15), () => c.body);
  fill(p, ox, (x, y) => inTri(x, y, [11, 5.0], [11, 5.65], [13.1, 5.45]), () => c.beak);
  fill(p, ox, (x, y) => inEllipse(x, y, 10.3, 5.1, 0.45, 0.45), () => (gull ? 0x22252b : 0xe8e8ee));
  wing(0, 0.3, 1);
}

/** Four wing-flap frames side by side (up → rising → down → rising); the bird faces right. */
export function paintBirdStrip(kind: 'crow' | 'gull'): Pixels {
  const p = blank(BIRD_W * FRAMES, BIRD_H);
  for (let f = 0; f < FRAMES; f++) paintBirdFrame(p, f * BIRD_W, f, kind === 'crow' ? CROW : GULL, kind === 'gull');
  return p;
}

/** A small silver fish in mid-leap: dark back, bright belly, a forked tail and a dorsal fin. */
export function paintFish(): Pixels {
  const p = blank(12, 7);
  fill(p, 0, (x, y) => inEllipse(x, y, 6.5, 3.5, 4.2, 1.7), (x, y) => (y > 3.9 ? 0xf4f8fb : x > 4 && x < 8 && y < 3.3 ? 0xdfe9ef : 0x9cb0bd));
  fill(p, 0, (x, y) => inTri(x, y, [3, 3.5], [0.3, 1.3], [0.3, 5.7]), () => 0x8197a6);
  fill(p, 0, (x, y) => inTri(x, y, [6, 2], [8, 2], [6.8, 0.6]), () => 0x7d93a2);
  fill(p, 0, (x, y) => inEllipse(x, y, 9.6, 3.2, 0.4, 0.4), () => 0x1d2a33);
  return p;
}

/** A flat white ripple ring (scaled and faded per jump). */
export function paintRing(): Pixels {
  const w = 24;
  const h = 12;
  const p = blank(w, h);
  const e = (x: number, y: number): number => Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2));
  fill(p, 0, (x, y) => e(x, y) <= 0.98 && e(x, y) >= 0.72, (x, y) => mixColor(0xffffff, 0xcfe6f2, Math.abs(e(x, y) - 0.85) / 0.13));
  return p;
}

/** A tiny round splash droplet. */
export function paintDrop(): Pixels {
  const p = blank(4, 4);
  fill(p, 0, (x, y) => inEllipse(x, y, 2, 2, 1.45, 1.45), (x, y) => (x < 2 && y < 2 ? 0xffffff : 0xcfe6f2));
  return p;
}

/** A soft dark ellipse for the bird's shadow on the ground (alpha set at run time). */
export function paintBirdShadow(): Pixels {
  const w = 14;
  const h = 6;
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
    if (!scene.textures.exists(key)) registerStrip(scene, key, toCanvas(paintBirdStrip(kind)), BIRD_W, FRAMES);
  }
  once(WILDLIFE_KEYS.fish, paintFish);
  once(WILDLIFE_KEYS.ring, paintRing);
  once(WILDLIFE_KEYS.drop, paintDrop);
  once(WILDLIFE_KEYS.shadow, paintBirdShadow);
}

import type Phaser from 'phaser';
import { ART_SCALE, registerStrip } from './canvas';
import { toCanvas, type Pixels } from './weatherArt';

/** Texture key of the falling autumn leaves (M40; the `wind_` prefix is what the perf tally counts). */
export const LEAF_KEY = 'wind_leaves';
/** Frames in the strip: broad leaf, slim leaf, curled leaf, small round (birch) leaf. */
export const LEAF_FRAMES = 4;
/** World size (px at zoom 1) of one frame; painted at ART_SCALE, shown at 1 / ART_SCALE. */
export const LEAF_WORLD = { w: 11, h: 7 } as const;

/** Light, neutral yellow: the particle tints (`WIND.leaves.tints`) give the colour. */
const BASE = [255, 246, 214] as const;
const SHADE = [204, 184, 140] as const;
/** The 1 art-px rim, ~38 % of the base luminance: separates a leaf from crowns and ground litter. */
const RIM = [100, 92, 72] as const;

type Shape = (x: number, y: number) => { a: number; shade: number } | null;

/** `d` < 1 inside an ellipse at (cx, cy), radii (rx, ry), rotated by `rot`. */
function ell(x: number, y: number, cx: number, cy: number, rx: number, ry: number, rot: number): number {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const dx = x - cx;
  const dy = y - cy;
  const u = (dx * c + dy * s) / rx;
  const v = (-dx * s + dy * c) / ry;
  return u * u + v * v;
}

/** A pointed leaf blade along `rot`: an ellipse pinched at both tips, with a darker midrib and half. */
function blade(cx: number, cy: number, rx: number, ry: number, rot: number): Shape {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return (x, y) => {
    const u = ((x - cx) * c + (y - cy) * s) / rx;
    const v = (-(x - cx) * s + (y - cy) * c) / ry;
    if (Math.abs(u) >= 1) return null;
    const q = Math.sqrt(1 - u * u);
    const half = q * (0.55 + 0.45 * q);
    if (Math.abs(v) >= half) return null;
    const rib = Math.abs(v) < 0.12 ? 0.5 : 0;
    return { a: 1, shade: rib + (v > 0 ? 0.25 : 0) };
  };
}

// Frame space is the art-px frame (LEAF_WORLD × ART_SCALE = 22 × 14), centre (11, 7).
const SHAPES: readonly Shape[] = [
  // Broad leaf, a little tilted.
  blade(11, 7, 9.2, 5.2, -0.3),
  // Slim leaf (willow, ash), the other way.
  blade(11, 7, 9.6, 3.4, 0.45),
  // Curled: the far half of the blade turned away (darker).
  (x, y) => {
    if (ell(x, y, 11, 7, 8.4, 4.8, 0.2) >= 1) return null;
    const far = ell(x, y, 11.6, 5.2, 7.2, 2.6, 0.2) < 1;
    return { a: 1, shade: far ? 0.6 : 0.15 };
  },
  // Round birch leaf with a stalk.
  (x, y) => {
    const d = ell(x, y, 12.4, 6.4, 6.4, 4.6, 0);
    if (d < 1) return { a: 1, shade: d < 0.25 ? 0.1 : 0.3 * d };
    if (y > 9.6 && y < 11 && x > 3 && x < 7.5) return { a: 1, shade: 0.7 };
    return null;
  },
];

const inside = (shape: Shape, x: number, y: number): boolean => shape(x + 0.5, y + 0.5) !== null;

/**
 * Paints the strip (3×3 supersampled, straight alpha) with a dark 1 art-px
 * rim; every frame keeps a 1 px transparent ring.
 */
export function paintLeaves(): Pixels {
  const fw = LEAF_WORLD.w * ART_SCALE;
  const fh = LEAF_WORLD.h * ART_SCALE;
  const width = fw * LEAF_FRAMES;
  const data = new Uint8ClampedArray(width * fh * 4);
  const ss = 3;
  SHAPES.forEach((shape, f) => {
    for (let y = 1; y < fh - 1; y++)
      for (let x = 1; x < fw - 1; x++) {
        let a = 0;
        let sh = 0;
        for (let sy = 0; sy < ss; sy++)
          for (let sx = 0; sx < ss; sx++) {
            const s = shape(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss);
            if (!s) continue;
            a += s.a;
            sh += s.shade * s.a;
          }
        if (a <= 0) continue;
        // The rim: a covered pixel with an uncovered 4-neighbour (by pixel centre).
        const edge =
          !inside(shape, x, y) ||
          !inside(shape, x - 1, y) ||
          !inside(shape, x + 1, y) ||
          !inside(shape, x, y - 1) ||
          !inside(shape, x, y + 1);
        const k = Math.min(1, sh / a);
        const i = (y * width + f * fw + x) * 4;
        for (let c = 0; c < 3; c++) {
          const body = (BASE[c] ?? 0) + ((SHADE[c] ?? 0) - (BASE[c] ?? 0)) * k;
          data[i + c] = Math.round(edge ? (RIM[c] ?? 0) : body);
        }
        data[i + 3] = Math.round((a / (ss * ss)) * 255);
      }
  });
  return { width, height: fh, data };
}

/** Bytes the leaf texture takes (RGBA). */
export function leafArtBytes(): number {
  const p = paintLeaves();
  return p.width * p.height * 4;
}

/** Registers the leaf strip once per game; it stays for the next match. */
export function generateLeafArt(scene: Phaser.Scene): void {
  if (scene.textures.exists(LEAF_KEY)) return;
  const p = paintLeaves();
  registerStrip(scene, LEAF_KEY, toCanvas(p), p.width / LEAF_FRAMES, LEAF_FRAMES);
}

import type Phaser from 'phaser';
import { ART_SCALE, registerStrip } from './canvas';
import { toCanvas, type Pixels } from './weatherArt';

/** Texture key of the falling autumn leaves (M40; the `wind_` prefix is what the perf tally counts). */
export const LEAF_KEY = 'wind_leaves';
/** Frames in the strip: broad leaf, slim leaf, curled leaf, small round (birch) leaf. */
export const LEAF_FRAMES = 4;
/** World size (px at zoom 1) of one frame; painted at ART_SCALE, shown at 1 / ART_SCALE. */
export const LEAF_WORLD = { w: 6, h: 4 } as const;

/** Light, neutral yellow: the particle tints (`WIND.leaves.tints`) give the colour. */
const BASE = [255, 246, 214] as const;
const SHADE = [196, 176, 132] as const;

type Shape = (x: number, y: number) => { a: number; shade: number } | null;

/** Signed coverage of an ellipse rotated by `rot`, `d` < 1 inside. */
function ell(x: number, y: number, cx: number, cy: number, rx: number, ry: number, rot: number): number {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const dx = x - cx;
  const dy = y - cy;
  const u = (dx * c + dy * s) / rx;
  const v = (-dx * s + dy * c) / ry;
  return u * u + v * v;
}

/** A pointed leaf blade along `rot`: an ellipse pinched at both tips, with a darker midrib. */
function blade(cx: number, cy: number, rx: number, ry: number, rot: number): Shape {
  return (x, y) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const u = ((x - cx) * c + (y - cy) * s) / rx;
    const v = (-(x - cx) * s + (y - cy) * c) / ry;
    if (Math.abs(u) >= 1) return null;
    const half = Math.sqrt(1 - u * u) * (0.55 + 0.45 * Math.sqrt(1 - u * u));
    if (Math.abs(v) >= half) return null;
    const rib = Math.abs(v) < 0.18 ? 0.45 : 0;
    return { a: 1, shade: rib + (v > 0 ? 0.25 : 0) };
  };
}

const SHAPES: readonly Shape[] = [
  // Broad leaf, a little tilted.
  blade(5.9, 4, 4.6, 2.9, -0.35),
  // Slim leaf (willow, ash), the other way.
  blade(6, 4, 4.9, 1.9, 0.5),
  // Curled: the far half of the blade turned away (darker), a light rim on the near edge.
  (x, y) => {
    const d = ell(x, y, 6, 4, 4.2, 2.6, 0.2);
    if (d >= 1) return null;
    const far = ell(x, y, 6.3, 3.0, 3.6, 1.5, 0.2) < 1;
    return { a: 1, shade: far ? 0.6 : d > 0.6 ? 0 : 0.2 };
  },
  // Small round birch leaf with a stalk.
  (x, y) => {
    const d = ell(x, y, 6.4, 3.8, 3.0, 2.5, 0);
    if (d < 1) return { a: 1, shade: d < 0.25 ? 0.1 : 0.3 * d };
    if (y > 5 && y < 6 && x > 2.2 && x < 4.4) return { a: 0.8, shade: 0.7 };
    return null;
  },
];

/** Paints the strip (3×3 supersampled, straight alpha); every frame keeps a 1 px transparent ring. */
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
        const k = Math.min(1, sh / a);
        const i = (y * width + f * fw + x) * 4;
        data[i] = Math.round(BASE[0] + (SHADE[0] - BASE[0]) * k);
        data[i + 1] = Math.round(BASE[1] + (SHADE[1] - BASE[1]) * k);
        data[i + 2] = Math.round(BASE[2] + (SHADE[2] - BASE[2]) * k);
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

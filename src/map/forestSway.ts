import { WIND } from '../config/visual';
import type { Pt2 } from '../iso/art/lighting/shadowGeometry';
import type { SwayVert } from '../iso/art/lighting/swayQuad';

/**
 * Foliage quads for the GPU sway (M40). Pure: local sprite px with the
 * trunk base at (0, 0), y up negative; the caller maps the corners through
 * the camera. `reach` is the screen-px lever of a corner (the shader moves it
 * `reach × lean`), so it scales with zoom.
 */

/** A frame's texcoords (Phaser `Frame.u0…v1`). */
export interface FrameUv {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

type Quad = [SwayVert, SwayVert, SwayVert, SwayVert];

/** Two stacked tree quads (lower, upper), each tl, bl, br, tr. */
export type TreeQuads = [Quad, Quad];

const vert = (): SwayVert => ({ x: 0, y: 0, u: 0, v: 0, reach: 0 });
const quad = (): Quad => [vert(), vert(), vert(), vert()];

/** Scratch quads for `treeQuads`: eight vertex objects, reused call after call. */
export function newTreeQuads(): TreeQuads {
  return [quad(), quad()];
}

/** `zoom × crownTop × (above / crownTop)²` = `zoom × above² / crownTop`, `above` the height over the trunk base. */
function lever(y: number, crownTop: number, zoom: number): number {
  const above = Math.max(0, -y);
  return crownTop > 0 ? (zoom * above * above) / crownTop : 0;
}

function put(o: SwayVert, x: number, y: number, u: number, v: number, reach: number): void {
  o.x = x;
  o.y = y;
  o.u = u;
  o.v = v;
  o.reach = reach;
}

/**
 * A tree as two stacked quads (tl, bl, br, tr): the lower from the sprite's
 * bottom (the part below the trunk base stays put) to a split row at
 * `splitFrac` of the crown height, the upper from the split to the top. The
 * lever grows quadratically with the height above the base (Plan decision:
 * the trunk stays almost straight, the crown bends): `reach = zoom × crownTop
 * × (height / crownTop)²` — 0 at the base, `splitFrac²` of the top's at the
 * split, `zoom × originY × h` at the top.
 *
 * Writes into `out` in place and returns it: the forest calls this for every
 * visible tree every frame, so it allocates nothing. The split row is written
 * into both quads (separate objects), so the caller may map each quad's
 * corners in place.
 */
export function treeQuads(
  left: number,
  top: number,
  w: number,
  h: number,
  uv: FrameUv,
  originY: number,
  zoom: number,
  out: TreeQuads = newTreeQuads(),
): TreeQuads {
  const crownTop = originY * h;
  const right = left + w;
  const bottom = top + h;
  const splitY = -WIND.sway.splitFrac * crownTop;
  const splitReach = lever(splitY, crownTop, zoom);
  const topReach = lever(top, crownTop, zoom);
  // v runs v0 (sprite top) → v1 (sprite bottom) over the frame height.
  const splitV = uv.v0 + (uv.v1 - uv.v0) * ((splitY - top) / h);
  const [lo, up] = out;
  put(lo[0], left, splitY, uv.u0, splitV, splitReach);
  put(lo[1], left, bottom, uv.u0, uv.v1, 0);
  put(lo[2], right, bottom, uv.u1, uv.v1, 0);
  put(lo[3], right, splitY, uv.u1, splitV, splitReach);
  put(up[0], left, top, uv.u0, uv.v0, topReach);
  put(up[1], left, splitY, uv.u0, splitV, splitReach);
  put(up[2], right, splitY, uv.u1, splitV, splitReach);
  put(up[3], right, top, uv.u1, uv.v0, topReach);
  return out;
}

/** The pre-M40 rigid sway angle (rad), kept for pipelines that cannot decode the sway tag. */
export function cpuRotation(timeMs: number, phase: number): number {
  return Math.sin(timeMs * 0.0011 + phase) * 0.025 + Math.sin(timeMs * 0.0031 + phase * 2) * 0.008;
}

/** The sprite rect rotated by `rot` about the trunk base (tl, bl, br, tr): the CPU fallback. */
export function rotatedCorners(left: number, top: number, w: number, h: number, rot: number): [Pt2, Pt2, Pt2, Pt2] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const p = (lx: number, ly: number): Pt2 => [lx * c - ly * s, lx * s + ly * c];
  const right = left + w;
  const bottom = top + h;
  return [p(left, top), p(left, bottom), p(right, bottom), p(right, top)];
}

/**
 * A bush as one quad (tl, bl, br, tr) around its origin: the top bends by
 * `zoom × h × bushScale`, the bottom stays. `flipX` mirrors the texture about
 * the rect's centre like Phaser's batchSprite (MultiPipeline): the rect stays
 * where the unflipped one is and only u0 / u1 swap, so the bend stays at the top.
 */
export function bushQuad(w: number, h: number, originX: number, originY: number, uv: FrameUv, flipX: boolean, zoom: number): Quad {
  const left = -originX * w;
  const right = left + w;
  const top = -originY * h;
  const bottom = top + h;
  const uL = flipX ? uv.u1 : uv.u0;
  const uR = flipX ? uv.u0 : uv.u1;
  const reach = zoom * h * WIND.sway.bushScale;
  return [
    { x: left, y: top, u: uL, v: uv.v0, reach },
    { x: left, y: bottom, u: uL, v: uv.v1, reach: 0 },
    { x: right, y: bottom, u: uR, v: uv.v1, reach: 0 },
    { x: right, y: top, u: uR, v: uv.v0, reach },
  ];
}

/** The fields of an Image that the bush sway path cannot reproduce (Phaser's Image satisfies it). */
export interface BushLike {
  readonly isCropped: boolean;
  readonly flipY: boolean;
  readonly rotation: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly hasPostPipeline: boolean;
  readonly preFX: { readonly list: readonly unknown[] } | null;
  readonly frame: { readonly x: number; readonly y: number; readonly customPivot: boolean };
}

/**
 * True when a bush must draw as a plain Phaser Image: a crop, a trimmed or
 * custom-pivot frame, a vertical flip, a rotation, a negative scale or a
 * pre / post FX. `bushQuad` only models an untrimmed, unrotated, positively
 * scaled rect that may be flipped in x.
 */
export function bushNeedsPlainPath(b: BushLike): boolean {
  return (
    b.isCropped ||
    b.flipY ||
    b.rotation !== 0 ||
    b.scaleX < 0 ||
    b.scaleY < 0 ||
    b.hasPostPipeline ||
    (b.preFX?.list.length ?? 0) > 0 ||
    b.frame.x !== 0 ||
    b.frame.y !== 0 ||
    b.frame.customPivot
  );
}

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

/**
 * A tree as two stacked quads (tl, bl, br, tr): the lower from the sprite's
 * bottom (the part below the trunk base stays put) to a split row at
 * `splitFrac` of the crown height, the upper from the split to the top. The
 * lever grows quadratically with the height above the base (Plan decision:
 * the trunk stays almost straight, the crown bends): `reach = zoom × crownTop
 * × (height / crownTop)²` — 0 at the base, `splitFrac²` of the top's at the
 * split, `zoom × originY × h` at the top.
 */
export function treeQuads(left: number, top: number, w: number, h: number, uv: FrameUv, originY: number, zoom: number): Quad[] {
  const crownTop = originY * h;
  const right = left + w;
  const bottom = top + h;
  const splitY = -WIND.sway.splitFrac * crownTop;
  const reachAt = (y: number) => {
    const above = Math.max(0, -y);
    const weight = crownTop > 0 ? (above / crownTop) ** 2 : 0;
    return zoom * crownTop * weight;
  };
  // v runs v0 (sprite top) → v1 (sprite bottom) over the frame height.
  const vAt = (y: number) => uv.v0 + (uv.v1 - uv.v0) * ((y - top) / h);
  const row = (y: number, reach: number, v: number): [SwayVert, SwayVert] => [
    { x: left, y, u: uv.u0, v, reach },
    { x: right, y, u: uv.u1, v, reach },
  ];
  const [bL, bR] = row(bottom, 0, uv.v1);
  const [sL, sR] = row(splitY, reachAt(splitY), vAt(splitY));
  const [tL, tR] = row(top, reachAt(top), uv.v0);
  return [
    [sL, bL, bR, sR],
    [tL, { ...sL }, { ...sR }, tR],
  ];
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
 * `zoom × h × bushScale`, the bottom stays. `flipX` mirrors the rect about the
 * origin and swaps u0/u1, like Phaser's flip, so the bend stays at the top.
 */
export function bushQuad(w: number, h: number, originX: number, originY: number, uv: FrameUv, flipX: boolean, zoom: number): Quad {
  const left = flipX ? -(1 - originX) * w : -originX * w;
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

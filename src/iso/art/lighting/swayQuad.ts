import { WIND } from '../../../config/visual';

/** The slice of Phaser's WebGLPipeline a sway quad writes into (structural: no Phaser import). */
export interface SwayTarget {
  vertexViewF32: Float32Array;
  vertexViewU32: Uint32Array;
  vertexCount: number;
  /** Unit of the bound texture (Phaser's batchQuad default). */
  currentUnit: number;
  currentShader: { vertexComponentCount: number };
  currentBatch: { start: number; count: number } | null;
  shouldFlush(amount: number): boolean;
  flush(): unknown;
  setTexture2D(texture: never): number;
  onBatch(gameObject: never): unknown;
}

/** One quad corner: screen position, texcoord and lever (`reach` ≤ 0 → does not bend). */
export interface SwayVert {
  x: number;
  y: number;
  u: number;
  v: number;
  reach: number;
}

/**
 * Batches one quad like `WebGLPipeline.batchQuad` (flush when full, bind
 * the texture on a new batch, 0-1-2 / 0-2-3 order, batch count, onBatch),
 * but tags bending corners for the sway vertex shader: their tint effect
 * is `WIND.tag + reach` and their texture unit slot carries `phase`.
 * Untagged corners are plain (tint effect 0, the bound unit). Only call
 * this on a sway pipeline (`isSwayPipeline`): elsewhere the tag is not
 * decoded.
 */
export function writeSwayQuad(
  p: SwayTarget,
  go: object,
  tl: SwayVert,
  bl: SwayVert,
  br: SwayVert,
  tr: SwayVert,
  tint: number,
  phase: number,
  texture: unknown,
): void {
  if (p.shouldFlush(6)) p.flush();
  let unit = p.currentUnit;
  if (!p.currentBatch) unit = p.setTexture2D(texture as never);

  const f32 = p.vertexViewF32;
  const u32 = p.vertexViewU32;
  const stride = p.currentShader.vertexComponentCount;
  let o = p.vertexCount * stride;
  const put = (c: SwayVert) => {
    const bend = c.reach > 0;
    f32[o] = c.x;
    f32[o + 1] = c.y;
    f32[o + 2] = c.u;
    f32[o + 3] = c.v;
    f32[o + 4] = bend ? phase : unit;
    f32[o + 5] = bend ? WIND.tag + c.reach : 0;
    u32[o + 6] = tint;
    o += stride;
  };
  put(tl);
  put(bl);
  put(br);
  put(tl);
  put(br);
  put(tr);

  p.vertexCount += 6;
  const batch = p.currentBatch;
  if (batch) batch.count = p.vertexCount - batch.start;
  p.onBatch(go as never);
}

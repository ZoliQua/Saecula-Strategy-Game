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
  /** Phaser's LightPipeline: false while the scene's LightManager is off (Light2D then draws nothing). */
  lightsActive?: boolean;
  shouldFlush(amount: number): boolean;
  flush(): unknown;
  /** LightPipeline binds the game object's normal map with the texture (no game object → the flat default). */
  setTexture2D(texture: never, gameObject: never): number;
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

/** True when a lit pipeline draws at all this camera pass (Phaser skips Light2D sprites otherwise). */
export function swayLightsActive(p: Pick<SwayTarget, 'lightsActive'>): boolean {
  return p.lightsActive !== false;
}

/**
 * Batches one quad like `WebGLPipeline.batchQuad` (flush when full, bind
 * the texture on a new batch, 0-1-2 / 0-2-3 order, batch count, onBatch),
 * but tags bending corners for the sway vertex shader: their tint effect
 * is `WIND.tag + reach` and their texture unit slot carries `phase`.
 * Untagged corners are plain (tint effect 0, the bound unit).
 *
 * Caller contract:
 *  - only on a sway pipeline (`isSwayPipeline`): elsewhere the tag is not
 *    decoded and `texId` would pick the wrong sampler;
 *  - call `pipeline.setGameObject(go, frame)` first, so the texture, the
 *    normal map and the normal rotation of `go` are bound; this function
 *    never switches texture or normal map in the middle of a batch, it only
 *    re-binds them (with `go`) when a flush starts a new batch;
 *  - like Phaser's `LightPipeline.batchSprite`, nothing is written while the
 *    lights are off (`swayLightsActive`).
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
  if (!swayLightsActive(p)) return;
  if (p.shouldFlush(6)) p.flush();
  let unit = p.currentUnit;
  if (!p.currentBatch) unit = p.setTexture2D(texture as never, go as never);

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

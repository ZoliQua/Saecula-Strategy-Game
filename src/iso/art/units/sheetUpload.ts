import type Phaser from 'phaser';
import type { AnimBlock, FrameRect } from './sheet';

/*
 * Texture registration and partial GPU upload shared by the lazily
 * painted sheets (UnitArt for units, DeerArt for the M38 deer).
 */

/** Replaces `key` with a canvas texture; `width` / `height` set the size UVs are computed against (a half-size mask keeps the albedo's UVs). */
export function replaceCanvasTexture(
  tm: Phaser.Textures.TextureManager,
  key: string,
  canvas: HTMLCanvasElement,
  width = canvas.width,
  height = canvas.height,
): Phaser.Textures.Texture | null {
  if (tm.exists(key)) tm.remove(key);
  return tm.create(key, canvas, width, height);
}

/**
 * Adds frames 0…count−1: each is its packed rectangle, trimmed back into
 * its logical box (so origin and feet line stay put), at 1 / `div` scale.
 */
export function addTrimmedFrames(tex: Phaser.Textures.Texture, count: number, rect: (k: number) => FrameRect, box: (k: number) => AnimBlock, div: number): void {
  for (let k = 0; k < count; k++) {
    const { x, y, w, h, ox, oy } = rect(k);
    const b = box(k);
    tex.add(k, 0, x / div, y / div, w / div, h / div)?.setTrim(b.w / div, b.h / div, ox / div, oy / div, w / div, h / div);
  }
}

/** One upload target: a texture source, the dirty frame's pixels for it, and its scale divisor. */
export type UploadTarget<D> = readonly [Phaser.Textures.TextureSource | undefined, (d: D) => ImageData | null, number];

/**
 * Uploads freshly painted rectangles into existing GPU textures
 * (texSubImage2D, at x / div, y / div): re-uploading whole sheets every
 * frame costs more than the painting itself. Restores the bound texture.
 */
export function uploadDirtyRects<D extends { readonly x: number; readonly y: number }>(gl: WebGLRenderingContext, dirty: readonly D[], targets: readonly UploadTarget<D>[]): void {
  gl.activeTexture(gl.TEXTURE0);
  const previous = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  for (const [source, pick, div] of targets) {
    const tex = source?.glTexture?.webGLTexture;
    if (!tex) continue;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const d of dirty) {
      const img = pick(d);
      if (img) gl.texSubImage2D(gl.TEXTURE_2D, 0, d.x / div, d.y / div, gl.RGBA, gl.UNSIGNED_BYTE, img);
    }
  }
  gl.bindTexture(gl.TEXTURE_2D, previous);
}

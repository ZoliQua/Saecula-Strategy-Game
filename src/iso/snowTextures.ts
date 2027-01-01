import type Phaser from 'phaser';
import { SNOW_OVERLAY } from '../config/visual';
import { registerCanvas } from './art/canvas';
import { shareNormalMap } from './art/lighting/litTextures';
import type { RoofPolygon } from './art/lighting/roofFaces';
import { hash2 } from './art/palette';
import { paintSnowOverlay } from './art/snowOverlayArt';
import { silhouetteKey } from './damageTextures';

type TextureHost = Pick<Phaser.Scene, 'textures'>;

const PREFIX = 'snow~';

/** Overlay keys, least recently used first. */
const overlays = new Set<string>();
/** Silhouettes painted once and found to hold no snow (no repaint each frame). */
const bare = new Set<string>();

/** The snow overlay key of a building texture (team variants share their base's). */
export function snowKeyFor(textureKey: string): string {
  return PREFIX + silhouetteKey(textureKey);
}

/**
 * Texture key of the snow overlay of a building texture, painted on first
 * need from the base texture's alpha and face log (`roofs`), at
 * SNOW_OVERLAY.scale. It borrows the base's normal map, so the sun and the
 * night light it like the roof beneath. Team variants share one overlay.
 * Returns null when nothing on it holds snow, the source is not a canvas,
 * or it is not painted yet and `mayPaint` is false (the caller's per-frame
 * paint budget). Beyond SNOW_OVERLAY.max the least recently used overlay
 * not in `inUse` is dropped, as is any whose source is gone.
 */
export function snowOverlayTexture(
  host: TextureHost,
  textureKey: string,
  roofs: readonly RoofPolygon[],
  inUse: ReadonlySet<string>,
  mayPaint = true,
): string | null {
  const base = silhouetteKey(textureKey);
  const key = PREFIX + base;
  if (overlays.has(key) && host.textures.exists(key)) {
    overlays.delete(key);
    overlays.add(key);
    return key;
  }
  if (bare.has(base) || !mayPaint || !host.textures.exists(base)) return null;
  const src = host.textures.get(base).getSourceImage();
  if (!(src instanceof HTMLCanvasElement) && !(src instanceof HTMLImageElement)) return null;
  let seed = 0;
  for (let i = 0; i < base.length; i++) seed = hash2(seed, base.charCodeAt(i), 5) * 0xffff;
  const canvas = paintSnowOverlay(src, roofs, SNOW_OVERLAY.scale, Math.floor(seed));
  if (!canvas) {
    bare.add(base);
    return null;
  }
  registerCanvas(host, key, canvas);
  // Same UV space as the base, so its (half-size) normal map fits the overlay.
  shareNormalMap(host, base, key);
  overlays.add(key);
  prune(host, inUse, key);
  return key;
}

/** True when the overlay of `textureKey` is painted (no paint budget needed). */
export function hasSnowOverlay(host: TextureHost, textureKey: string): boolean {
  const key = snowKeyFor(textureKey);
  return overlays.has(key) && host.textures.exists(key);
}

function drop(host: TextureHost, key: string): void {
  if (host.textures.exists(key)) {
    // Detach the borrowed normal source so removing the overlay leaves the base's intact.
    host.textures.get(key).dataSource = [];
    host.textures.remove(key);
  }
  overlays.delete(key);
}

function prune(host: TextureHost, inUse: ReadonlySet<string>, keep: string): void {
  for (const key of [...overlays]) {
    const sourceGone = !host.textures.exists(key.slice(PREFIX.length));
    if (!sourceGone && overlays.size <= SNOW_OVERLAY.max) continue;
    if (key === keep || inUse.has(key)) continue;
    drop(host, key);
  }
}

/**
 * Drops the overlay painted from `textureKey` (call before removing a
 * base building texture: the overlay borrows its normal map). Team
 * variants own no overlay, so releasing one does nothing.
 */
export function releaseSnowFor(host: TextureHost, textureKey: string): void {
  if (silhouetteKey(textureKey) !== textureKey) return;
  bare.delete(textureKey);
  drop(host, PREFIX + textureKey);
}

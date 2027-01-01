import type Phaser from 'phaser';
import { SNOW_OVERLAY } from '../config/visual';
import { registerCanvas } from './art/canvas';
import { shareNormalMap } from './art/lighting/litTextures';
import { holdsSnow, type RoofPolygon } from './art/lighting/roofFaces';
import { hash2 } from './art/palette';
import { beginSnowOverlay, finishSnowOverlay, type MoreWork, type SnowPaint } from './art/snowOverlayArt';
import { silhouetteKey } from './damageTextures';

type TextureHost = Pick<Phaser.Scene, 'textures'>;

const PREFIX = 'snow~';

/** Overlay keys, least recently used first. */
const overlays = new Set<string>();
/** Paints in progress by overlay key, oldest first (CPU memory only, no texture yet). */
const pending = new Map<string, SnowPaint>();
/** Silhouettes found to hold no snow (never read back again). */
const bare = new Set<string>();

/** The snow overlay key of a building texture (team variants share their base's). */
export function snowKeyFor(textureKey: string): string {
  return PREFIX + silhouetteKey(textureKey);
}

/**
 * Texture key of the snow overlay of a building texture, painted on need
 * from the base texture's alpha and face log (`roofs`), at
 * SNOW_OVERLAY.scale. It borrows the base's normal map, so the sun and the
 * night light it like the roof beneath. Team variants share one overlay.
 *
 * Painting is resumable and paced by `more` (the caller's per-frame time
 * budget): every unit of work — the check for a bare silhouette, the
 * source read-back, each face or row, the upload — runs only after
 * `more()` allows it, so a paint spreads over frames. Null until the
 * overlay is finished, when nothing on it holds snow, or when the source
 * is not a canvas or image. Beyond SNOW_OVERLAY.max the least recently
 * used overlay not in `inUse` is dropped, as is any whose source is gone.
 */
export function snowOverlayTexture(
  host: TextureHost,
  textureKey: string,
  roofs: readonly RoofPolygon[],
  inUse: ReadonlySet<string>,
  more: MoreWork = () => true,
): string | null {
  const base = silhouetteKey(textureKey);
  const key = PREFIX + base;
  if (overlays.has(key) && host.textures.exists(key)) {
    overlays.delete(key);
    overlays.add(key);
    return key;
  }
  if (bare.has(base) || !host.textures.exists(base) || !more()) return null;
  let paint = pending.get(key);
  if (!paint) {
    const started = begin(host, base, roofs);
    if (!started) return null;
    paint = started;
    pending.set(key, paint);
    trimPending();
    if (!more()) return null;
  }
  if (!paint.job.step(more) || !more()) return null;
  pending.delete(key);
  overlays.delete(key);
  registerCanvas(host, key, finishSnowOverlay(paint));
  // Same UV space as the base, so its (half-size) normal map fits the overlay.
  shareNormalMap(host, base, key);
  overlays.add(key);
  prune(host, inUse, key);
  return key;
}

function begin(host: TextureHost, base: string, roofs: readonly RoofPolygon[]): SnowPaint | null {
  if (!roofs.some(holdsSnow)) {
    bare.add(base);
    return null;
  }
  const src = host.textures.get(base).getSourceImage();
  if (!(src instanceof HTMLCanvasElement) && !(src instanceof HTMLImageElement)) return null;
  let seed = 0;
  for (let i = 0; i < base.length; i++) seed = hash2(seed, base.charCodeAt(i), 5) * 0xffff;
  const paint = beginSnowOverlay(src, roofs, SNOW_OVERLAY.scale, Math.floor(seed));
  if (!paint) bare.add(base);
  return paint;
}

/** Keeps at most SNOW_OVERLAY.max paints in progress (the oldest is dropped and restarts on need). */
function trimPending(): void {
  for (const key of pending.keys()) {
    if (pending.size <= SNOW_OVERLAY.max) return;
    pending.delete(key);
  }
}

function drop(host: TextureHost, key: string): void {
  if (host.textures.exists(key)) {
    // Detach the borrowed normal source so removing the overlay leaves the base's intact.
    host.textures.get(key).dataSource = [];
    host.textures.remove(key);
  }
  overlays.delete(key);
  pending.delete(key);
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

/** Drops every snow overlay and paint in progress (snow gone, or the match ends): summer holds no snow texture. */
export function releaseAllSnow(host: TextureHost): void {
  for (const key of [...overlays]) drop(host, key);
  pending.clear();
  bare.clear();
}

/** Number of snow overlay textures held (tests, perf scripts). */
export function snowOverlayCount(): number {
  return overlays.size;
}

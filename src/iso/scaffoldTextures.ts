import type Phaser from 'phaser';
import { SCAFFOLD } from '../config/visual';
import { makeCanvas, registerCanvas } from './art/canvas';
import { hash2 } from './art/palette';
import type { RoofPolygon } from './art/lighting/roofFaces';
import { ScaffoldJob } from './art/scaffoldArt';
import { snowOverlaySize, type MoreWork } from './art/snowOverlayArt';
import { silhouetteKey } from './damageTextures';

type TextureHost = Pick<Phaser.Scene, 'textures'>;

const PREFIX = 'scaffold~';

interface Paint {
  readonly canvas: HTMLCanvasElement;
  readonly job: ScaffoldJob;
}

/** Overlay keys, least recently used first. */
const overlays = new Set<string>();
/** Paints in progress by overlay key, oldest first. */
const pending = new Map<string, Paint>();

/** The scaffold overlay key of a building texture (team variants share their base's). */
export function scaffoldKeyFor(textureKey: string): string {
  return PREFIX + silhouetteKey(textureKey);
}

/**
 * Texture key of the scaffold overlay of a building texture (M41), painted
 * on need from the base texture's alpha (and its face log `roofs`, so it
 * stops at the eaves) at SCAFFOLD.scale: one read-back,
 * then a resumable ScaffoldJob paced by `more` (the caller's per-frame
 * budget). No normal map: Phaser's default flat normal lights it (half the
 * memory). Null until finished or when the source is not a canvas / image.
 * Beyond SCAFFOLD.max the least recently used overlay not in `inUse` is
 * dropped, as is any whose source is gone.
 */
export function scaffoldTexture(
  host: TextureHost,
  textureKey: string,
  footprintW: number,
  inUse: ReadonlySet<string>,
  more: MoreWork = () => true,
  roofs: readonly RoofPolygon[] = [],
): string | null {
  const base = silhouetteKey(textureKey);
  const key = PREFIX + base;
  if (overlays.has(key) && host.textures.exists(key)) {
    overlays.delete(key);
    overlays.add(key);
    return key;
  }
  if (!host.textures.exists(base) || !more()) return null;
  let paint = pending.get(key);
  if (!paint) {
    const started = begin(host, base, footprintW, roofs);
    if (!started) return null;
    paint = started;
    pending.set(key, paint);
    trimPending();
    if (!more()) return null;
  }
  if (!paint.job.step(more) || !more()) return null;
  pending.delete(key);
  const ctx = paint.canvas.getContext('2d')!;
  const img = ctx.createImageData(paint.canvas.width, paint.canvas.height);
  img.data.set(paint.job.pixels());
  ctx.putImageData(img, 0, 0);
  registerCanvas(host, key, paint.canvas);
  overlays.delete(key);
  overlays.add(key);
  prune(host, inUse, key);
  return key;
}

function begin(host: TextureHost, base: string, footprintW: number, roofs: readonly RoofPolygon[]): Paint | null {
  const src = host.textures.get(base).getSourceImage();
  if (!(src instanceof HTMLCanvasElement) && !(src instanceof HTMLImageElement)) return null;
  const { w, h } = snowOverlaySize(src.width, src.height, SCAFFOLD.scale);
  const { canvas, ctx } = makeCanvas(w, h, true);
  ctx.drawImage(src, 0, 0, w, h);
  const alpha = ctx.getImageData(0, 0, w, h);
  ctx.clearRect(0, 0, w, h);
  let seed = 0;
  for (let i = 0; i < base.length; i++) seed = hash2(seed, base.charCodeAt(i), 9) * 0xffff;
  return { canvas, job: new ScaffoldJob(alpha, footprintW, SCAFFOLD.scale, Math.floor(seed), roofs) };
}

function trimPending(): void {
  for (const key of pending.keys()) {
    if (pending.size <= SCAFFOLD.max) return;
    pending.delete(key);
  }
}

function drop(host: TextureHost, key: string): void {
  if (host.textures.exists(key)) host.textures.remove(key);
  overlays.delete(key);
  pending.delete(key);
}

function prune(host: TextureHost, inUse: ReadonlySet<string>, keep: string): void {
  for (const key of [...overlays]) {
    const sourceGone = !host.textures.exists(key.slice(PREFIX.length));
    if (!sourceGone && overlays.size <= SCAFFOLD.max) continue;
    if (key === keep || inUse.has(key)) continue;
    drop(host, key);
  }
}

/** Drops the overlay painted from `textureKey` (team variants own none). */
export function releaseScaffoldFor(host: TextureHost, textureKey: string): void {
  if (silhouetteKey(textureKey) !== textureKey) return;
  drop(host, PREFIX + textureKey);
}

/** Drops every scaffold overlay and paint in progress. */
export function releaseAllScaffold(host: TextureHost): void {
  for (const key of [...overlays]) drop(host, key);
  pending.clear();
}

/** Number of scaffold overlay textures held (tests, perf scripts, dev stats). */
export function scaffoldOverlayCount(): number {
  return overlays.size;
}

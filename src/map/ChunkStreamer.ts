import type Phaser from 'phaser';
import { TERRAIN_STREAM } from '../config/visual';
import { attachNormalMap, flatGroundNormal } from '../iso/art/lighting/litTextures';
import { CHUNK_LEVELS, chunkWants, type ChunkLevel, type ChunkRect, type ChunkWants, type WorldView } from './chunkPlan';
import type { BakedChunk } from './TerrainBake';

type Level = ChunkLevel;
const rank = (l: Level): number => CHUNK_LEVELS.indexOf(l);
const perLevel = <T>(make: (l: Level) => T): Record<Level, T> => ({ full: make('full'), mid: make('mid'), half: make('half') });
/** Linear resolution of each streamed level (of the full texture). */
const SCALE: Readonly<Record<Level, number>> = { full: 1, mid: TERRAIN_STREAM.midScale, half: 0.5 };

/** Decodes a stored chunk PNG, optionally resized (createImageBitmap; injectable for tests). */
export type ChunkDecoder = (blob: Blob, resize?: { readonly width: number; readonly height: number }) => Promise<ImageBitmap>;

const browserDecoder: ChunkDecoder = (blob, resize) =>
  resize
    ? createImageBitmap(blob, { resizeWidth: resize.width, resizeHeight: resize.height, resizeQuality: 'high' })
    : createImageBitmap(blob);

interface Slot {
  readonly image: Phaser.GameObjects.Image;
  readonly rect: ChunkRect;
  readonly baked: BakedChunk;
  readonly keys: Readonly<Record<Level, string>>;
  /** Resident textures. */
  readonly has: Record<Level, boolean>;
  /** The bitmap behind a resident streamed texture (closed when it is dropped). */
  readonly bitmap: Record<Level, ImageBitmap | null>;
  /** A decode is in flight / its result waits for a frame with budget. */
  readonly decoding: Record<Level, boolean>;
  readonly ready: Record<Level, ImageBitmap | null>;
  /** Failed decodes per level, and the earliest retry. */
  readonly failures: Record<Level, number>;
  readonly retryAt: Record<Level, number>;
  shown: string;
}

/**
 * Keeps terrain chunk textures only where the camera can use them
 * (texture memory budget; a 128×128 map bakes ~95 MB of chunks).
 *
 * Terrain is never blank: every chunk keeps a tiny always-resident
 * 1/8-resolution texture (baked by TerrainBake, ~1.5 MB for a 128 map),
 * shown whenever nothing sharper is resident yet (camera jumps, a fast
 * zoom-out, a failed decode). Restores for a jump's destination start
 * in the first update after it.
 *
 * Every chunk is baked once, behind the loading card, and kept as a PNG
 * blob (~150 KB). Near the view a chunk holds its full-resolution texture
 * (or, zoomed out between `lodZoom` and `midZoom`, a three-quarter mid
 * one); in an outer ring, or everywhere when zoomed out below `lodZoom`, a
 * half-resolution one; far away nothing (chunkWants decides). Restores
 * are decoded, and scaled, off the main thread (createImageBitmap) ahead
 * of the view margin; installing one is a texture upload of a bitmap
 * (~0.2 ms), done within TERRAIN_STREAM.budgetMs per frame. A texture is
 * dropped only once another kept one is resident (or none is kept), so
 * panning and zooming never drop to a hole.
 */
export class ChunkStreamer {
  private readonly slots: Slot[];
  private destroyed = false;

  constructor(
    private readonly scene: Pick<Phaser.Scene, 'textures'>,
    baked: readonly BakedChunk[],
    private readonly decoder: ChunkDecoder = browserDecoder,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.slots = baked.map((b) => ({
      image: b.image,
      rect: b.rect,
      baked: b,
      keys: { full: b.key, mid: `${b.key}~mid`, half: `${b.key}~half` },
      has: { full: true, mid: false, half: false },
      bitmap: perLevel(() => null),
      decoding: perLevel(() => false),
      ready: perLevel(() => null),
      failures: perLevel(() => 0),
      retryAt: perLevel(() => 0),
      shown: b.key,
    }));
  }

  /** Puts every chunk image on pipeline `key` (the season grade swaps it in and out, M37). */
  setPipeline(key: string): void {
    for (const s of this.slots) s.image.setPipeline(key);
  }

  /**
   * Resident textures, plus the CPU-side memory streaming holds (dev
   * diagnostics, memory tally): decoded bitmaps behind resident streamed
   * textures and the stored PNG blobs.
   */
  stats(): { full: number; mid: number; half: number; chunks: number; bitmapBytes: number; blobBytes: number } {
    let bitmapBytes = 0;
    let blobBytes = 0;
    for (const s of this.slots) {
      for (const l of CHUNK_LEVELS) for (const bm of [s.bitmap[l], s.ready[l]]) if (bm) bitmapBytes += bm.width * bm.height * 4;
      blobBytes += s.baked.blob?.size ?? 0;
    }
    return {
      full: this.slots.filter((s) => s.has.full).length,
      mid: this.slots.filter((s) => s.has.mid).length,
      half: this.slots.filter((s) => s.has.half).length,
      chunks: this.slots.length,
      bitmapBytes,
      blobBytes,
    };
  }

  update(view: WorldView, zoom: number): void {
    const deadline = this.now() + TERRAIN_STREAM.budgetMs;
    let installed = false;
    for (const s of this.slots) {
      const w = chunkWants(s.rect, view, zoom, TERRAIN_STREAM);
      const keep = keptLevels(s, w);
      // Any streamed texture resident covers the wait for the wanted one (the low texture is the last resort).
      const bare = !CHUNK_LEVELS.some((l) => s.has[l]);
      if (w.want !== 'none' && !s.has[w.want]) this.fetch(s, w.want);
      // The half texture as the cheap fallback first, when nothing streamed is resident.
      if (w.want !== 'none' && w.want !== 'half' && bare) this.fetch(s, 'half');
      for (const level of [...CHUNK_LEVELS].reverse()) {
        const bm = s.ready[level];
        if (!bm || (installed && this.now() >= deadline)) continue;
        s.ready[level] = null;
        const fallback = w.want !== 'none' && rank(level) > rank(w.want) && !CHUNK_LEVELS.some((l) => s.has[l]);
        if ((level === w.want || fallback || (keep[level] && level === 'half')) && !s.has[level]) {
          this.install(s, level, bm);
          installed = true;
        } else bm.close();
      }
      // Never a hole: a texture goes only once another kept one is resident (or none is kept).
      // Drops share the frame budget (freeing many baked canvases at once is a GC spike).
      const anyKept = CHUNK_LEVELS.some((l) => keep[l]);
      for (const level of CHUNK_LEVELS) {
        if (!s.has[level] || keep[level]) continue;
        if (level === 'full' && !s.baked.blob) continue;
        const replaced = CHUNK_LEVELS.some((l) => l !== level && s.has[l] && keep[l]);
        if (!replaced && anyKept) continue;
        if (level !== 'half') {
          if (installed && this.now() >= deadline) continue;
          installed = true;
        }
        this.drop(s, level);
      }
      this.show(s, w.show);
    }
  }

  /**
   * Visibility only, against the current view: run right before rendering,
   * so a camera moved after update() (minimap click, jump hotkey handled by
   * another scene) never renders a frame with stale culling (blank ground).
   */
  cull(view: WorldView): void {
    for (const s of this.slots) {
      const r = s.rect;
      s.image.setVisible(r.x < view.x + view.width && r.x + r.w > view.x && r.y < view.y + view.height && r.y + r.h > view.y);
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const s of this.slots) {
      s.image.destroy();
      for (const level of CHUNK_LEVELS) {
        if (this.scene.textures.exists(s.keys[level])) this.scene.textures.remove(s.keys[level]);
        s.bitmap[level]?.close();
        s.ready[level]?.close();
        s.bitmap[level] = null;
        s.ready[level] = null;
      }
      if (this.scene.textures.exists(s.baked.lowKey)) this.scene.textures.remove(s.baked.lowKey);
    }
  }

  /**
   * Starts decoding the stored PNG at `level` (once; the result waits in
   * `ready`). A failed decode is retried after TERRAIN_STREAM.retryMs, at
   * most `decodeRetries` times; the low texture shows meanwhile.
   */
  private fetch(s: Slot, level: Level): void {
    const blob = s.baked.blob;
    if (!blob || s.decoding[level] || s.ready[level]) return;
    if (s.failures[level] > TERRAIN_STREAM.decodeRetries || this.now() < s.retryAt[level]) return;
    s.decoding[level] = true;
    const f = SCALE[level];
    const resize = f === 1 ? undefined : { width: Math.ceil(s.rect.w * f), height: Math.ceil(s.rect.h * f) };
    this.decoder(blob, resize).then(
      (bm) => {
        s.decoding[level] = false;
        if (this.destroyed) bm.close();
        else s.ready[level] = bm;
      },
      () => {
        s.decoding[level] = false;
        s.failures[level]++;
        s.retryAt[level] = this.now() + TERRAIN_STREAM.retryMs;
      },
    );
  }

  private install(s: Slot, level: Level, bm: ImageBitmap): void {
    const key = s.keys[level];
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    // 3rd-party interop: Phaser uploads any TexImageSource; an ImageBitmap skips the canvas readback.
    this.scene.textures.addImage(key, bm as unknown as HTMLImageElement);
    attachNormalMap(this.scene, key, s.baked.normal ?? flatGroundNormal());
    s.bitmap[level] = bm;
    s.has[level] = true;
  }

  /** Removes a texture after moving the image off it (a removed texture must not stay on a game object). */
  private drop(s: Slot, level: Level): void {
    s.has[level] = false;
    const key = s.keys[level];
    if (s.shown === key) this.show(s, false);
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    s.bitmap[level]?.close();
    s.bitmap[level] = null;
    if (level === 'full') s.baked.canvas = null;
  }

  /** Points the image at its best resident texture (at worst the low one), drawn at the chunk's world size. */
  private show(s: Slot, inView: boolean): void {
    const best = CHUNK_LEVELS.find((l) => s.has[l]);
    const key = best ? s.keys[best] : s.baked.lowKey;
    if (s.shown !== key) {
      s.image.setTexture(key);
      s.image.setDisplaySize(s.rect.w, s.rect.h);
      s.shown = key;
    }
    s.image.setVisible(inView);
  }
}

/**
 * Which resident levels may stay this frame: those chunkWants keeps, less
 * the coarser ones made redundant by the wanted level being resident.
 */
function keptLevels(s: Pick<Slot, 'has'>, w: ChunkWants): Record<Level, boolean> {
  const base: Record<Level, boolean> = { full: w.keepFull, mid: w.keepMid, half: w.keepHalf };
  if (w.want === 'none' || !s.has[w.want]) return base;
  const wantRank = rank(w.want);
  return perLevel((l) => base[l] && rank(l) <= wantRank);
}

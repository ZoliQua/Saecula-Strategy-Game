import Phaser from 'phaser';
import { LIGHTING_ENABLED, UNIT_SHADOW_DOWNSCALE } from '../../../config/visual';
import { shadowKey } from '../lighting/litTextures';
import { DEER_FRAME_COUNT, DEER_PER_HEADING, DEER_SHADOW, buildDeerFigure, deerFrameBox, deerGeometry, deerPaintOrder, deerRaster } from './deerSheet';
import { spendPaintBudget } from './paintBudget';
import type { FrameRaster } from './raster';
import { halfNormalBlock, shadowBlock } from './sheet';

/*
 * M38 deer texture, baked lazily on the first sighting (render only; the
 * herd logic never imports this). One texture `wildlife_deer` holds the
 * stag and doe frames (deerSheet.ts layout); its half-size normal map is
 * the texture's data source (Light2D), and a cast-shadow silhouette is
 * kept as `shadowKey(DEER_KEY)` at 1 / UNIT_SHADOW_DOWNSCALE. No team
 * mask. The soft contact shadow is baked into the frames.
 */

export const DEER_KEY = 'wildlife_deer';

export interface DeerArtHandle {
  readonly key: string;
  /** Sprite origin Y (feet) per frame, in its logical box. */
  readonly originY: Float32Array;
  readonly painted: Uint8Array;
}

interface DirtyFrame {
  readonly x: number;
  readonly y: number;
  readonly albedo: ImageData;
  readonly normal: ImageData | null;
  readonly shadow: ImageData | null;
}

interface DeerSheetState extends DeerArtHandle {
  readonly albedo: HTMLCanvasElement;
  readonly normal: HTMLCanvasElement | null;
  readonly shadow: HTMLCanvasElement | null;
  queue: number[];
  rasters: Map<string, FrameRaster>;
  /** Frame whose resumable rasterization is in progress (−1 = none). */
  active: number;
  dirty: DirtyFrame[];
}

let state: DeerSheetState | null = null;

function cpuCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(2, w);
  c.height = Math.max(2, h);
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

const ctx2d = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas context unavailable');
  return ctx;
};

function createState(): DeerSheetState {
  const g = deerGeometry();
  const originY = new Float32Array(DEER_FRAME_COUNT);
  for (let k = 0; k < DEER_FRAME_COUNT; k++) {
    const b = deerFrameBox(k);
    originY[k] = b.feetY / b.h;
  }
  return {
    key: DEER_KEY,
    originY,
    painted: new Uint8Array(DEER_FRAME_COUNT),
    albedo: cpuCanvas(g.width, g.height),
    normal: LIGHTING_ENABLED ? cpuCanvas(g.width / 2, g.height / 2) : null,
    shadow: LIGHTING_ENABLED ? cpuCanvas(g.width / UNIT_SHADOW_DOWNSCALE, g.height / UNIT_SHADOW_DOWNSCALE) : null,
    queue: deerPaintOrder(),
    rasters: new Map(),
    active: -1,
    dirty: [],
  };
}

/** Paints frame `k` (resumable: false = stopped at `deadline`, continue on the next call). */
function paintFrame(s: DeerSheetState, k: number, deadline: number): boolean {
  if (s.painted[k]) return true;
  const raster = deerRaster(k, s.rasters);
  if (s.active !== k) {
    const fig = buildDeerFigure(k);
    raster.begin(fig.prims, fig.mats.list, DEER_SHADOW);
    s.active = k;
  }
  if (!raster.step(deadline)) return false;
  s.active = -1;
  const px = raster.pixels;
  const { x, y, w, h } = deerGeometry().frames[k] ?? { x: 0, y: 0, w: 0, h: 0 };
  const albedo = new ImageData(px.albedo.slice(), w, h);
  const normal = s.normal ? halfNormalBlock(px, w, h) : null;
  const shadow = s.shadow ? shadowBlock(px.coverage, w, h) : null;
  ctx2d(s.albedo).putImageData(albedo, x, y);
  if (s.normal && normal) ctx2d(s.normal).putImageData(normal, x / 2, y / 2);
  if (s.shadow && shadow) ctx2d(s.shadow).putImageData(shadow, x / UNIT_SHADOW_DOWNSCALE, y / UNIT_SHADOW_DOWNSCALE);
  s.dirty.push({ x, y, albedo, normal, shadow });
  s.painted[k] = 1;
  return true;
}

/** Paints queued frames until `deadline` or `maxFrames`; returns how many were finished. */
function paintSome(s: DeerSheetState, deadline: number, maxFrames = Infinity): number {
  let n = 0;
  while (s.queue.length > 0 && n < maxFrames) {
    const k = s.queue[0];
    if (k === undefined) break;
    if (!s.painted[k]) {
      if (!paintFrame(s, k, deadline)) break;
      n++;
    }
    s.queue.shift();
    if (performance.now() >= deadline) break;
  }
  if (s.queue.length === 0) s.rasters.clear();
  return n;
}

function register(scene: Phaser.Scene, s: DeerSheetState): void {
  const tm = scene.textures;
  const g = deerGeometry();
  const frames = (tex: Phaser.Textures.Texture, div: number) => {
    for (let k = 0; k < DEER_FRAME_COUNT; k++) {
      const r = g.frames[k];
      if (!r) continue;
      const b = deerFrameBox(k);
      tex.add(k, 0, r.x / div, r.y / div, r.w / div, r.h / div)?.setTrim(b.w / div, b.h / div, r.ox / div, r.oy / div, r.w / div, r.h / div);
    }
  };
  const create = (key: string, canvas: HTMLCanvasElement): Phaser.Textures.Texture | null => {
    if (tm.exists(key)) tm.remove(key);
    return tm.create(key, canvas, canvas.width, canvas.height);
  };
  const albedo = create(DEER_KEY, s.albedo);
  if (!albedo) return;
  frames(albedo, 1);
  // Half size: Light2D samples it with the albedo's UVs (as the unit sheets).
  if (s.normal) albedo.setDataSource(s.normal);
  if (s.shadow) {
    const shadow = create(shadowKey(DEER_KEY), s.shadow);
    if (shadow) frames(shadow, UNIT_SHADOW_DOWNSCALE);
  }
  // Creating the textures uploaded everything painted so far.
  s.dirty = [];
}

/**
 * The deer texture, created on first use: the sheets are allocated and
 * graze 0 of every heading and both variants is painted at once (a deer
 * is never invisible). Null on the canvas renderer (no wildlife there).
 * A texture removed elsewhere is registered again from the kept canvases
 * without repainting.
 */
export function deerArt(scene: Phaser.Scene): DeerArtHandle | null {
  if (!(scene.game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return null;
  if (state && scene.textures.exists(DEER_KEY)) return state;
  if (!state) {
    state = createState();
    paintSome(state, Infinity, 10);
  }
  register(scene, state);
  return state;
}

/** Continues the lazy painting within `budgetMs` and uploads the painted rectangles. */
export function pumpDeerArt(scene: Phaser.Scene, budgetMs: number): void {
  const s = state;
  if (!s || s.queue.length === 0) return;
  spendPaintBudget([s], budgetMs, (item, remainingMs) => {
    const painted = paintSome(item, performance.now() + remainingMs);
    if (painted > 0) refresh(scene, item);
    return { worked: painted > 0 || item.active >= 0 };
  });
}

/** Frame to show for `k`: itself once painted, else graze 0 of the same variant and heading. */
export function readyDeerFrame(k: number): number {
  if (state?.painted[k]) return k;
  return k - (k % DEER_PER_HEADING);
}

/** Frames still waiting to be painted (dev diagnostics, tests). */
export function deerFramesLeft(): number {
  return state ? state.queue.length : 0;
}

/** Drops the deer textures and sheets (match end). */
export function releaseDeerArt(scene: Phaser.Scene): void {
  for (const key of [DEER_KEY, shadowKey(DEER_KEY)]) if (scene.textures.exists(key)) scene.textures.remove(key);
  state = null;
}

/** Uploads the frames painted since the last call (partial texSubImage2D, as UnitArt.refresh). */
function refresh(scene: Phaser.Scene, s: DeerSheetState): void {
  const dirty = s.dirty;
  s.dirty = [];
  const tm = scene.textures;
  const renderer = scene.game.renderer;
  if (!tm.exists(DEER_KEY) || !(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
  const gl = renderer.gl;
  if (!gl) return;
  const albedo = tm.get(DEER_KEY);
  const targets: Array<[Phaser.Textures.TextureSource | undefined, (d: DirtyFrame) => ImageData | null, number]> = [
    [albedo.source[0], (d) => d.albedo, 1],
    [albedo.dataSource[0], (d) => d.normal, 2],
    [tm.exists(shadowKey(DEER_KEY)) ? tm.get(shadowKey(DEER_KEY)).source[0] : undefined, (d) => d.shadow, UNIT_SHADOW_DOWNSCALE],
  ];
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

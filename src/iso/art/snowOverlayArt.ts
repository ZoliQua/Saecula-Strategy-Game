import { SNOW_OVERLAY } from '../../config/visual';
import { makeCanvas } from './canvas';
import { baked } from './lighting/normalLayer';
import { faceUp, holdsSnow, type RoofPolygon } from './lighting/roofFaces';
import {
  dot,
  normalize,
  N_LEFT,
  N_RIGHT,
  N_UP,
  type Vec3,
} from './lighting/viewSpace';
import { hash2, valueNoise } from './palette';

type Pt = readonly [number, number];

/** RGBA pixels (only alpha is read) of the source texture scaled to the overlay size. */
export interface AlphaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Overlay size for a source texture of `width` × `height` px. */
export function snowOverlaySize(
  width: number,
  height: number,
  scale: number = SNOW_OVERLAY.scale,
): { w: number; h: number } {
  return {
    w: Math.max(1, Math.ceil(width * scale)),
    h: Math.max(1, Math.ceil(height * scale)),
  };
}

/** The painter's baked light direction (upper left, like the albedo's lit +v walls and shaded +u walls). */
const LIGHT: Vec3 = normalize([
  N_UP[0] + 0.55 * N_LEFT[0] - 0.35 * N_RIGHT[0],
  N_UP[1] + 0.55 * N_LEFT[1] - 0.35 * N_RIGHT[1],
  N_UP[2] + 0.55 * N_LEFT[2] - 0.35 * N_RIGHT[2],
]);

/** Sub-pixel sample offsets (2×2) for anti-aliased face edges. */
const SUB: readonly Pt[] = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
];

/** The sub-sample offsets along one axis (SUB is their 2×2 product, row-major). */
const SUB_OFF = [0.25, 0.75] as const;

interface Edge {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
}

interface SnowFace {
  /** Base coverage 0..1 (steepness, ground). */
  readonly cover: number;
  /** Baked sun factor 0..1 of the face. */
  readonly sun: number;
  readonly ground: boolean;
  /** Edges whose outside looks down the screen (eaves, front edges) and up (ridges), overlay px. */
  readonly lower: readonly Edge[];
  readonly upper: readonly Edge[];
}

function segDist(e: Edge, x: number, y: number): number {
  const dx = e.bx - e.ax;
  const dy = e.by - e.ay;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 > 0
      ? Math.max(0, Math.min(1, ((x - e.ax) * dx + (y - e.ay) * dy) / len2))
      : 0;
  const ex = x - (e.ax + t * dx);
  const ey = y - (e.ay + t * dy);
  // Not Math.hypot: it is several times slower in V8, and this runs per pixel per edge.
  return Math.sqrt(ex * ex + ey * ey);
}

function nearestEdge(edges: readonly Edge[], x: number, y: number): number {
  let d = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = segDist(edges[i]!, x, y);
    if (e < d) d = e;
  }
  return d;
}

function nearLine(
  pts: readonly Pt[],
  half: number,
  x: number,
  y: number,
): boolean {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!;
    const [bx, by] = pts[i]!;
    if (segDist({ ax, ay, bx, by }, x, y) <= half) return true;
  }
  return pts.length === 1 && Math.hypot(x - pts[0]![0], y - pts[0]![1]) <= half;
}

/** Even-odd scanline fill of a polygon into the 2×2 sub-sample owner map (`top`), sub-row by sub-row. */
function fillPoly(
  top: Int32Array,
  w: number,
  pts: readonly Pt[],
  id: number,
  iy0: number,
  iy1: number,
): void {
  const xs: number[] = [];
  for (let y = iy0; y <= iy1; y++) {
    for (let row = 0; row < 2; row++) {
      const py = y + SUB_OFF[row]!;
      xs.length = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]!;
        const [xj, yj] = pts[j]!;
        if (yi > py !== yj > py)
          xs.push(((xj - xi) * (py - yi)) / (yj - yi) + xi);
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let col = 0; col < 2; col++) {
          const sx = SUB_OFF[col]!;
          const from = Math.max(0, Math.ceil(xs[k]! - sx));
          const to = Math.min(w - 1, Math.ceil(xs[k + 1]! - sx) - 1);
          const s = row * 2 + col;
          for (let x = from; x <= to; x++) top[(y * w + x) * 4 + s] = id;
        }
      }
    }
  }
}

/** Lower and upper edges of a (near-convex) face, by the outward normal's screen direction. */
function faceEdges(pts: readonly Pt[]): { lower: Edge[]; upper: Edge[] } {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const lower: Edge[] = [];
  const upper: Edge[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.5) continue;
    let nx = (by - ay) / len;
    let ny = -(bx - ax) / len;
    // Outward: away from the centroid.
    if (((ax + bx) / 2 - cx) * nx + ((ay + by) / 2 - cy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    if (ny > 0.45) lower.push({ ax, ay, bx, by });
    else if (ny < -0.45) upper.push({ ax, ay, bx, by });
  }
  return { lower, upper };
}

function snowFace(face: RoofPolygon, pts: readonly Pt[]): SnowFace {
  const up = faceUp(face);
  const { minUp, fullUp, groundCover } = SNOW_OVERLAY;
  const steep = Math.max(0, Math.min(1, (up - minUp) / (fullUp - minUp)));
  const cover = face.ground ? groundCover : 0.25 + 0.75 * Math.sqrt(steep);
  const sun = face.n ? Math.max(0, Math.min(1, dot(face.n, LIGHT))) : 0;
  const { lower, upper } = face.ground
    ? { lower: [], upper: [] }
    : faceEdges(pts);
  return { cover, sun, ground: face.ground === true, lower, upper };
}

/** Luminance 0..1 of the source pixels (for the roof detail high-pass). */
function luminance(img: AlphaImage): Float32Array {
  const { width: w, height: h, data } = img;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++)
    lum[i] =
      (0.3 * (data[i * 4] ?? 0) +
        0.59 * (data[i * 4 + 1] ?? 0) +
        0.11 * (data[i * 4 + 2] ?? 0)) /
      255;
  return lum;
}

/**
 * High-pass luminance at one pixel (its tile rows, shingles, thatch),
 * scaled by SNOW_OVERLAY.detail and clamped, so snow follows the cover
 * beneath instead of reading as a flat white plane. 0 on the border.
 */
function detailAt(
  lum: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
): number {
  if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return 0;
  let sum = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) sum += lum[(y + dy) * w + x + dx]!;
  const d = (lum[y * w + x]! - sum / 9) * SNOW_OVERLAY.detail;
  return Math.max(-0.12, Math.min(0.12, d));
}

const rgb = (c: number): [number, number, number] => [
  (c >> 16) & 255,
  (c >> 8) & 255,
  c & 255,
];

const sunCol = rgb(SNOW_OVERLAY.color);
const shadeCol = rgb(SNOW_OVERLAY.shade);
const edgeCol = rgb(SNOW_OVERLAY.edge);

/** One unit of snow-paint work is allowed while this returns true (a per-frame time budget). */
export type MoreWork = () => boolean;

/**
 * Snow overlay pixels for one building silhouette: snow on every logged
 * face that looks up enough (roofFaces.ts), hidden where a later face
 * covers it, so it follows each roof's own outline — hips, gables,
 * turrets, flat tops, wall walks — and never a flat cap. Steep slopes hold
 * patchy snow (seeded value noise), flat ones a full blanket; snow drifts
 * thicker toward the eaves and ends in a bright rim with a cool slab
 * edge, thins over ridges; ground plates get a trodden, patchier layer.
 * Shading is a soft bake (the sprite's normal map lights it in game).
 * Every pixel is clipped to the source alpha.
 *
 * Resumable:  * step() rasterizes one face or shades one row per unit of work, asking
 * `more` before each unit after the first, so a frame's budget caps the
 * cost and a paint spreads over frames without a spike.
 */
export class SnowOverlayJob {
  private readonly w: number;
  private readonly h: number;
  private readonly scaled: ReadonlyArray<readonly Pt[]>;
  private readonly snowy: readonly boolean[];
  private readonly faces: ReadonlyArray<SnowFace | null>;
  private readonly top: Int32Array;
  private readonly out: Uint8ClampedArray;
  private lum: Float32Array | null = null;
  private face = 0;
  private row = 0;

  constructor(
    private readonly alpha: AlphaImage,
    private readonly roofs: readonly RoofPolygon[],
    private readonly scale: number = SNOW_OVERLAY.scale,
    private readonly seed = 0,
  ) {
    this.w = alpha.width;
    this.h = alpha.height;
    this.scaled = roofs.map((f) =>
      f.pts.map(([x, y]) => [x * scale, y * scale] as const),
    );
    this.snowy = roofs.map(holdsSnow);
    this.faces = roofs.map((f, i) =>
      this.snowy[i] ? snowFace(f, this.scaled[i]!) : null,
    );
    // Topmost face per sub-sample, in painter's order.
    this.top = new Int32Array(this.w * this.h * SUB.length).fill(-1);
    this.out = new Uint8ClampedArray(this.w * this.h * 4);
  }

  /** True once every row is shaded. */
  get done(): boolean {
    return this.row >= this.h;
  }

  /** Runs units of work while `more()` allows (always at least one); true when done. */
  step(more: MoreWork = () => true): boolean {
    let first = true;
    while (!this.done && (first || more())) {
      first = false;
      if (this.face < this.roofs.length) this.rasterize(this.face++);
      else if (!this.lum) this.lum = luminance(this.alpha);
      else this.shadeRow(this.row++);
    }
    return this.done;
  }

  /** The finished pixels (run step() until done first). */
  pixels(): Uint8ClampedArray {
    return this.out;
  }

  private rasterize(i: number): void {
    const f = this.roofs[i]!;
    const pts = this.scaled[i]!;
    if (pts.length === 0) return;
    const half = f.stroke !== undefined ? (f.stroke * this.scale) / 2 : 0;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x - half);
      y0 = Math.min(y0, y - half);
      x1 = Math.max(x1, x + half);
      y1 = Math.max(y1, y + half);
    }
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(this.w - 1, Math.ceil(x1));
    const iy1 = Math.min(this.h - 1, Math.ceil(y1));
    if (f.stroke !== undefined) {
      for (let y = iy0; y <= iy1; y++) {
        for (let x = ix0; x <= ix1; x++) {
          for (let s = 0; s < SUB.length; s++) {
            const [sx, sy] = SUB[s]!;
            if (nearLine(pts, half, x + sx, y + sy))
              this.top[(y * this.w + x) * SUB.length + s] = i;
          }
        }
      }
      return;
    }
    if (pts.length >= 3) fillPoly(this.top, this.w, pts, i, iy0, iy1);
  }

  private shadeRow(y: number): void {
    const { w, h } = this;
    const lum = this.lum!;
    const { patchPx, eaveLipPx, ridgePx } = SNOW_OVERLAY;
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const src = this.alpha.data[p * 4 + 3] ?? 0;
      if (src === 0) continue;
      // The snow face covering most sub-samples (later face on ties).
      let owner = -1;
      let count = 0;
      for (let s = 0; s < SUB.length; s++) {
        const i = this.top[p * SUB.length + s]!;
        if (i < 0 || !this.snowy[i]) continue;
        let c = 0;
        for (let t = 0; t < SUB.length; t++)
          if (this.top[p * SUB.length + t] === i) c++;
        if (c > count || (c === count && i > owner)) {
          owner = i;
          count = c;
        }
      }
      const face = owner >= 0 ? this.faces[owner] : null;
      if (!face) continue;
      let snowFrac = 0;
      for (let s = 0; s < SUB.length; s++) {
        const i = this.top[p * SUB.length + s]!;
        if (i >= 0 && this.snowy[i]) snowFrac++;
      }
      snowFrac /= SUB.length;

      const cx = x + 0.5;
      const cy = y + 0.5;
      const lip =
        face.lower.length > 0 ? nearestEdge(face.lower, cx, cy) : Infinity;
      const ridge =
        face.upper.length > 0 ? nearestEdge(face.upper, cx, cy) : Infinity;
      const cell = face.ground ? patchPx * 1.8 : patchPx;
      const noise =
        valueNoise(cx / cell, cy / cell, this.seed) * 0.65 +
        valueNoise(cx / (cell * 0.4), cy / (cell * 0.4), this.seed + 1) * 0.35;
      // Snow slides down and piles at the eaves.
      const drift =
        lip < eaveLipPx * 3 ? 0.35 * (1 - lip / (eaveLipPx * 3)) : 0;
      const cover = Math.min(1.2, face.cover + drift);
      let a = Math.max(0, Math.min(1, (cover * 1.15 - noise) / 0.18));
      const rim = lip < eaveLipPx && face.cover > 0.3;
      if (rim) a = 1;
      if (ridge < ridgePx) a *= 0.55 + (0.45 * ridge) / ridgePx;
      if (a <= 0) continue;

      // Sunlit white to cool shade, soft baked (the normal map lights it in game).
      const t = face.sun;
      const lightK = baked(0.84 + 0.2 * t);
      // The roof's own rows and tiles show faintly through the blanket; broad drifts vary its tone.
      const drifts =
        0.97 +
        0.06 * valueNoise(cx / (cell * 4), cy / (cell * 4), this.seed + 3);
      const grain =
        (0.975 + 0.04 * hash2(x, y, this.seed + 7)) *
        drifts *
        (1 + detailAt(lum, w, h, x, y));
      const wet = 0.9 + 0.1 * a;
      let r =
        (shadeCol[0] + (sunCol[0] - shadeCol[0]) * t) * lightK * grain * wet;
      let g =
        (shadeCol[1] + (sunCol[1] - shadeCol[1]) * t) * lightK * grain * wet;
      let b =
        (shadeCol[2] + (sunCol[2] - shadeCol[2]) * t) * lightK * grain * wet;
      if (rim) {
        // Bright rounded rim, with the slab's cool edge right on the eave line.
        const k = lip < 0.6 ? 0.55 : 0;
        const lift = lip < 0.6 ? 0 : 0.35;
        r = (r + (255 - r) * lift) * (1 - k) + edgeCol[0] * k;
        g = (g + (255 - g) * lift) * (1 - k) + edgeCol[1] * k;
        b = (b + (255 - b) * lift) * (1 - k) + edgeCol[2] * k;
      }
      this.out[p * 4] = r;
      this.out[p * 4 + 1] = g;
      this.out[p * 4 + 2] = b;
      this.out[p * 4 + 3] = Math.round(a * snowFrac * src);
    }
  }
}

/** Snow overlay pixels of a silhouette in one go (a SnowOverlayJob run to the end); null when no face holds snow. */
export function snowOverlayPixels(
  alpha: AlphaImage,
  roofs: readonly RoofPolygon[],
  scale: number = SNOW_OVERLAY.scale,
  seed = 0,
): Uint8ClampedArray | null {
  if (!roofs.some(holdsSnow)) return null;
  const job = new SnowOverlayJob(alpha, roofs, scale, seed);
  job.step();
  return job.pixels();
}

/** A snow overlay paint in progress: its canvas and the resumable job filling it. */
export interface SnowPaint {
  readonly canvas: HTMLCanvasElement;
  readonly job: SnowOverlayJob;
}

/**
 * Starts the snow overlay (snowOverlaySize of `source`) for a building
 * texture and its face log: reads the source back once at overlay size and
 * returns the job to step (SnowOverlayJob.step) and then finishSnowOverlay.
 * Null when no face holds snow (nothing is read back).
 */
export function beginSnowOverlay(
  source: CanvasImageSource & { width: number; height: number },
  roofs: readonly RoofPolygon[],
  scale: number = SNOW_OVERLAY.scale,
  seed = 0,
): SnowPaint | null {
  if (!roofs.some(holdsSnow)) return null;
  const { w, h } = snowOverlaySize(source.width, source.height, scale);
  const { canvas, ctx } = makeCanvas(w, h, true);
  ctx.drawImage(source, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return { canvas, job: new SnowOverlayJob(img, roofs, scale, seed) };
}

/** Writes a finished job's pixels into its canvas and returns the canvas. */
export function finishSnowOverlay(paint: SnowPaint): HTMLCanvasElement {
  const { canvas, job } = paint;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, canvas.height);
  img.data.set(job.pixels());
  ctx.putImageData(img, 0, 0);
  return canvas;
}

import { SCAFFOLD } from '../../config/visual';
import { ART_SCALE, BUILDING_BOTTOM_PAD } from './canvas';
import { holdsSnow, type RoofPolygon } from './lighting/roofFaces';
import { hash2, shade } from './palette';
import type { AlphaImage, MoreWork } from './snowOverlayArt';

/**
 * Timber scaffolding painted over a building's own silhouette (M41): pure
 * pixels, no canvas, no Phaser. The overlay is the silhouette's size
 * (SCAFFOLD.scale of the building texture). Its two iso faces meet at the
 * front corner `cx`; their ground edges run up at 2:1 from there
 * (`g(x) = gy − |x − cx| / 2`). Poles stand on those edges, ledger planks
 * follow them at even heights (so they wrap both faces like the walls do),
 * braces cross the bays, and a ladder leans on the left face. Where the
 * painter's face log (`roofs`, texture px) puts a roof over a column, the
 * scaffold stops just above its eave. Nothing reaches more than
 * SCAFFOLD.overhangPx above the silhouette's top in a column, nor outside
 * the silhouette grown by that margin.
 */

type Unit = () => void;

/** Face shading: the painter's light comes from the upper left. */
/** A roof face counts toward the eave when it is at least this share of the largest face over the column. */
const ROOF_SHARE = 0.25;
const LEFT_FACE = 1.06;
const RIGHT_FACE = 0.8;

export class ScaffoldJob {
  private readonly w: number;
  private readonly h: number;
  private readonly out: Uint8ClampedArray;
  /** First silhouette row per column, −1 where the column is empty. */
  private readonly top: Int32Array;
  private readonly grown: Uint8Array;
  /** Lowest roof row per column (the eave), −1 where no roof face covers it. */
  private readonly eave: Float32Array;
  private readonly k: number;
  private readonly cx: number;
  private readonly gy: number;
  private readonly reach: number;
  private readonly scale: number;
  private readonly units: Unit[] = [];
  private next = 0;
  private scanned = false;

  constructor(
    private readonly alpha: AlphaImage,
    private readonly footprintW: number,
    scale: number = SCAFFOLD.scale,
    private readonly seed = 0,
    private readonly roofs: readonly RoofPolygon[] = [],
  ) {
    this.w = alpha.width;
    this.h = alpha.height;
    this.out = new Uint8ClampedArray(this.w * this.h * 4);
    this.top = new Int32Array(this.w).fill(-1);
    this.grown = new Uint8Array(this.w * this.h);
    this.eave = new Float32Array(this.w).fill(-1);
    this.scale = scale;
    this.k = ART_SCALE * scale;
    this.cx = this.w / 2;
    this.gy = (this.h / scale - BUILDING_BOTTOM_PAD) * scale;
    this.reach = Math.round(SCAFFOLD.overhangPx * this.k);
  }

  /** Runs units of work while `more()` allows; true once the paint is finished. */
  step(more: MoreWork = () => true): boolean {
    if (!this.scanned) {
      if (!more()) return false;
      this.scan();
    }
    while (this.next < this.units.length) {
      if (!more()) return false;
      this.units[this.next++]!();
    }
    return true;
  }

  pixels(): Uint8ClampedArray {
    return this.out;
  }

  private g(x: number): number {
    return this.gy - Math.abs(x - this.cx) / 2;
  }

  /**
   * Highest row a scaffold pixel may take in column `x` (Infinity: the
   * column is empty): just above the eave where a roof covers the column
   * (the scaffold hugs the walls, the roof stays clear), else just above
   * the silhouette's top.
   */
  private ceiling(x: number): number {
    const t = this.top[x] ?? -1;
    if (t < 0) return Infinity;
    return Math.max(t, this.eave[x] ?? -1) - this.reach;
  }

  private scan(): void {
    this.scanned = true;
    const { w, h, top } = this;
    const sil = new Uint8Array(w * h);
    const data = this.alpha.data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if ((data[(y * w + x) * 4 + 3] ?? 0) >= SCAFFOLD.alphaMin) {
          sil[y * w + x] = 1;
          if (top[x]! < 0) top[x] = y;
        }
    // Square dilation by `reach` (separable: rows, then columns).
    const r = this.reach;
    const rows = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0, seen = -Infinity; x < w; x++) {
        if (sil[y * w + x]) seen = x;
        if (x - seen <= r) rows[y * w + x] = 1;
      }
      for (let x = w - 1, seen = Infinity; x >= 0; x--) {
        if (sil[y * w + x]) seen = x;
        if (seen - x <= r) rows[y * w + x] = 1;
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0, seen = -Infinity; y < h; y++) {
        if (rows[y * w + x]) seen = y;
        if (y - seen <= r) this.grown[y * w + x] = 1;
      }
      for (let y = h - 1, seen = Infinity; y >= 0; y--) {
        if (rows[y * w + x]) seen = y;
        if (seen - y <= r) this.grown[y * w + x] = 1;
      }
    }
    this.roofLine();
    this.plan();
  }

  /**
   * The eave per column. Faces (snow-holding, not ground, not a stroke)
   * whose low point in a column sits less than two ledger levels above the
   * ground line there are plinths, steps or porch roofs and are skipped.
   * Of the rest, every face at least ROOF_SHARE of the largest one over the
   * column counts, and the lowest of their low points wins: the main eave,
   * not a tower cap or a small dormer above it.
   */
  private roofLine(): void {
    const minRise = 2 * SCAFFOLD.ledgerEveryPx * this.k;
    const area = new Float32Array(this.w);
    const lows: { area: number; low: Float32Array }[] = [];
    for (const face of this.roofs) {
      if (face.ground || face.stroke !== undefined || !holdsSnow(face) || face.pts.length < 3) continue;
      const pts = face.pts.map(([x, y]) => [x * this.scale, y * this.scale] as const);
      let a = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j]![0] - pts[i]![0]) * (pts[j]![1] + pts[i]![1]);
      a = Math.abs(a) / 2;
      const low = new Float32Array(this.w).fill(-1);
      const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
      const x1 = Math.min(this.w - 1, Math.ceil(Math.max(...pts.map((p) => p[0]))));
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        let y = -1;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [ax, ay] = pts[i]!;
          const [bx, by] = pts[j]!;
          if (ax > px === bx > px) continue;
          y = Math.max(y, ay + ((px - ax) * (by - ay)) / (bx - ax));
        }
        if (y < 0 || y > this.g(px) - minRise) continue;
        low[x] = y;
        if (a > area[x]!) area[x] = a;
      }
      lows.push({ area: a, low });
    }
    for (const { area: a, low } of lows)
      for (let x = 0; x < this.w; x++) {
        const y = low[x]!;
        if (y >= 0 && a >= ROOF_SHARE * area[x]! && y > this.eave[x]!) this.eave[x] = y;
      }
  }

  private put(x: number, y: number, color: number, a = 255): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return;
    if (y < this.ceiling(x) || !this.grown[y * this.w + x]) return;
    const i = (y * this.w + x) * 4;
    this.out[i] = (color >> 16) & 255;
    this.out[i + 1] = (color >> 8) & 255;
    this.out[i + 2] = color & 255;
    this.out[i + 3] = a;
  }

  private face(x: number): number {
    return x < this.cx ? LEFT_FACE : RIGHT_FACE;
  }

  /** Pole columns, left to right, where the silhouette has a top. */
  private poles(): Array<{ x: number; i: number }> {
    const step = SCAFFOLD.poleEveryPx * this.k;
    const out: Array<{ x: number; i: number }> = [];
    const n = Math.ceil(this.w / step);
    for (let i = -n; i <= n; i++) {
      const x = Math.round(this.cx + i * step);
      if (x >= 0 && x < this.w - 1 && (this.top[x] ?? -1) >= 0) out.push({ x, i });
    }
    return out;
  }

  private plan(): void {
    const poles = this.poles();
    const z = SCAFFOLD.ledgerEveryPx * this.k;
    const highest = this.gy - Math.min(...poles.map((p) => this.ceiling(p.x)), this.gy);
    const levels = Math.max(0, Math.floor(highest / z));
    // Braces first (behind the poles), one bay at a time.
    for (let b = 0; b + 1 < poles.length; b++) {
      const a = poles[b]!;
      const c = poles[b + 1]!;
      if (c.i - a.i !== 1) continue;
      this.units.push(() => this.brace(a.x, c.x, b, levels, z));
    }
    for (const p of poles) this.units.push(() => this.pole(p.x, p.i));
    for (let j = 1; j <= levels; j++) this.units.push(() => this.ledger(j * z));
    if (this.footprintW >= SCAFFOLD.ladderMinWidth) this.units.push(() => this.ladder(z));
  }

  private pole(x: number, i: number): void {
    const jitter = 0.9 + 0.2 * hash2(this.seed, i, 41);
    const lit = shade(SCAFFOLD.wood, jitter * this.face(x));
    const dark = shade(SCAFFOLD.woodDark, jitter * this.face(x));
    const bottom = Math.round(this.g(x));
    const top = this.ceiling(x);
    for (let y = bottom; y >= top; y--) {
      this.put(x, y, lit);
      this.put(x + 1, y, dark);
    }
  }

  /** One ledger plank at height `z` along both faces, with its shadow row beneath. */
  private ledger(z: number): void {
    for (let x = 0; x < this.w; x++) {
      if ((this.top[x] ?? -1) < 0) continue;
      const y = Math.round(this.g(x) - z);
      if (y < this.ceiling(x)) continue;
      const f = this.face(x);
      // A two-row board: lit top edge, body, then its shadow on the wall.
      if (y - 1 >= this.ceiling(x)) this.put(x, y - 1, shade(SCAFFOLD.plank, f * 1.12));
      this.put(x, y, shade(SCAFFOLD.plank, f * 0.92));
      this.put(x, y + 1, shade(SCAFFOLD.woodDark, f * 0.8));
    }
  }

  /** Diagonals across the bay between two neighbouring poles, alternating per bay and level. */
  private brace(xa: number, xb: number, bay: number, levels: number, z: number): void {
    const color = shade(SCAFFOLD.woodDark, this.face((xa + xb) / 2) * 1.1);
    for (let j = 0; j < levels; j++) {
      if ((j + bay) % 2 !== 0) continue;
      const up = (bay >> 1) % 2 === 0;
      const x0 = up ? xa : xb;
      const x1 = up ? xb : xa;
      const y0 = this.g(x0) - j * z;
      const y1 = this.g(x1) - (j + 1) * z;
      const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
      for (let s = 0; s <= n; s++) {
        const t = n === 0 ? 0 : s / n;
        this.put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, color);
      }
    }
  }

  /** A ladder on the left face, between the front pole and its left neighbour. */
  private ladder(z: number): void {
    const x = Math.round(this.cx - (SCAFFOLD.poleEveryPx * this.k) / 2);
    const rails = [x - 1, x + 1];
    const top = Math.max(...rails.map((r) => this.ceiling(r)), this.g(x) - 3 * z);
    const rail = shade(SCAFFOLD.plank, LEFT_FACE * 1.08);
    const rung = shade(SCAFFOLD.wood, LEFT_FACE);
    for (const r of rails) for (let y = Math.round(this.g(r)); y >= top; y--) this.put(r, y, rail);
    for (let y = Math.round(this.g(x)) - 2; y >= top; y -= 3) this.put(x, y, rung);
  }
}

/** One-shot scaffold pixels (tests). */
export function scaffoldPixels(
  alpha: AlphaImage,
  footprintW: number,
  scale: number = SCAFFOLD.scale,
  seed = 0,
  roofs: readonly RoofPolygon[] = [],
): Uint8ClampedArray {
  const job = new ScaffoldJob(alpha, footprintW, scale, seed, roofs);
  job.step();
  return job.pixels();
}

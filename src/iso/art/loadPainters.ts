import { LOADS } from '../../config/visualCarry';
import type { LoadKind, LoadSize, LoadView } from '../../game/loads';
import { ART_SCALE } from './canvas';
import { hash2, mix, shade } from './palette';

/**
 * M42 — the painters of the carried-load cells (cell-local texture px, y down):
 * a barked log bundle, a burlap gold sack, wicker baskets of berries and
 * grain, a heap of silver fish. Each returns a colour or null; `loadArt.ts`
 * supersamples them and adds the units' dark rim.
 */

/** One strip cell in texture px (LOADS.cell × ART_SCALE). */
export const LOAD_CELL = {
  w: LOADS.cell.w * ART_SCALE,
  h: LOADS.cell.h * ART_SCALE,
} as const;

/** Colour 0xRRGGBB of a shape at a point, or null outside it. */
export type Paint = (x: number, y: number) => number | null;

/** Cell-local anchor: the load's bottom-centre. */
const CX = LOAD_CELL.w / 2;
const B = LOADS.originY * LOAD_CELL.h;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** The first layer that paints wins (front to back). */
const stack =
  (...layers: readonly Paint[]): Paint =>
  (x, y) => {
    for (const l of layers) {
      const c = l(x, y);
      if (c !== null) return c;
    }
    return null;
  };
/** Mirrors a painter about the cell's centre line. */
const mirror =
  (p: Paint): Paint =>
  (x, y) =>
    p(LOAD_CELL.w - x, y);
/** Fills whole texture pixels (glints stay crisp after supersampling). */
const pixels =
  (pts: readonly (readonly [number, number])[], c: number): Paint =>
  (x, y) =>
    pts.some(([px, py]) => Math.floor(x) === px && Math.floor(y) === py) ? c : null;

// ---- wood ------------------------------------------------------------------------------------

const BARK = 0x7b5433;
const BARK_DARK = 0x4e321c;
const GRAIN_PALE = 0xdcb67e;
const GRAIN_RING = 0xb08650;
const ROPE = 0xa48652;
const ROPE_DARK = 0x6e5530;

/** Pale end grain with rings and a dark pith, bark at the edge; `e` is 0 centre .. 1 edge. */
function endGrain(e: number, seed: number, lit: number): number {
  if (e > 0.84) return shade(BARK_DARK, 0.9 + lit * 0.2);
  if (e < 0.14) return 0x8e6a3c;
  const ring = (e * 3.4 + hash2(seed, 3) * 0.5) % 1 < 0.2;
  return shade(ring ? GRAIN_RING : GRAIN_PALE, 0.86 + lit * 0.2);
}

/** Bark shading across a log: `v` −1 top .. 1 bottom, `x` along for the bark texture. */
function barkAt(x: number, v: number, seed: number): number {
  const lit = v < -0.35 && v > -0.8 ? 1.22 : 1.04 - v * 0.28;
  const flake = (hash2(Math.floor(x / 2.2) + seed * 7, Math.floor((v + 1) * 2.2), seed) - 0.5) * 0.22;
  const crack = hash2(Math.floor(x / 3.1) + seed, Math.floor((v + 1) * 3.2), seed + 9) > 0.78;
  const edge = Math.abs(v) > 0.78 ? 0.55 : 1;
  const tone = 0.9 + hash2(seed, 17) * 0.2;
  return shade(crack ? BARK_DARK : BARK, (lit + flake) * edge * tone);
}

interface Log {
  readonly x0: number;
  readonly x1: number;
  readonly cy: number;
  readonly r: number;
  readonly seed: number;
}

/** A log lying across the view, its cut end (a narrow ellipse) facing right. */
function sideLog({ x0, x1, cy, r, seed }: Log): Paint {
  const rx = r * 0.5;
  return (x, y) => {
    const ex = (x - x1) / rx;
    const ey = (y - cy) / r;
    const end = ex * ex + ey * ey;
    if (end < 1) return endGrain(Math.sqrt(end), seed, -ex * 0.5 - ey * 0.5);
    if (x > x1) return null;
    const v = (y - cy) / r;
    if (x >= x0 && Math.abs(v) < 1) return barkAt(x, v, seed);
    const bx = (x - x0) / rx;
    if (bx * bx + v * v < 1) return barkAt(x, v, seed);
    return null;
  };
}

/** A log seen end on: a round cut face with a glimpse of its bark behind (up and right). */
function endLog(cx: number, cy: number, r: number, seed: number): Paint {
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.hypot(dx, dy) / r;
    if (d < 1) return endGrain(d, seed, (-dx - dy) / (2 * r));
    const tail = Math.hypot(dx - 1.4, dy + 1.2) / r;
    if (tail < 1) return barkAt(x + y, clamp01(tail) * (dy > 0 ? 1 : -1), seed);
    return null;
  };
}

/** Twisted rope bands over `body` at the given x positions (across view). */
function ropeBands(body: Paint, xs: readonly number[]): Paint {
  return (x, y) => {
    if (!xs.some((bx) => Math.abs(x - bx) < 0.95)) return null;
    if (body(x, y) === null && body(x, y - 0.4) === null && body(x, y + 0.4) === null) return null;
    return (x * 0.6 + y) % 1.6 < 0.8 ? ROPE : ROPE_DARK;
  };
}

/** A rope hugging the outline of round ends (along view): a band just outside the faces. */
function ropeLoop(ends: readonly (readonly [number, number, number])[], bandY: number): Paint {
  return (x, y) => {
    if (Math.abs(y - bandY) > 1.0) return null;
    let near = Infinity;
    for (const [cx, cy, r] of ends) near = Math.min(near, Math.hypot(x - cx, y - cy) - r);
    if (near > 1.1) return null;
    return (x * 0.7 + y * 0.4) % 1.6 < 0.8 ? ROPE : ROPE_DARK;
  };
}

function woodAcross(big: boolean): Paint {
  // Depth runs up and right; the front log is listed first.
  const len = big ? 21 : 18;
  const x0 = CX - len / 2 - 1.2;
  const logs: Log[] = big
    ? [
        { x0, x1: x0 + len, cy: B - 2.5, r: 2.5, seed: 1 },
        { x0: x0 + 0.8, x1: x0 + len + 0.6, cy: B - 6.6, r: 2.4, seed: 4 },
        { x0: x0 + 1.5, x1: x0 + len + 1.6, cy: B - 3.8, r: 2.4, seed: 2 },
        { x0: x0 + 2.3, x1: x0 + len + 2.2, cy: B - 7.9, r: 2.3, seed: 5 },
        { x0: x0 + 3, x1: x0 + len + 3.1, cy: B - 5.1, r: 2.3, seed: 3 },
      ]
    : [
        { x0, x1: x0 + len, cy: B - 2.5, r: 2.5, seed: 1 },
        { x0: x0 + 0.8, x1: x0 + len + 0.9, cy: B - 6.3, r: 2.4, seed: 3 },
        { x0: x0 + 1.6, x1: x0 + len + 1.8, cy: B - 3.8, r: 2.4, seed: 2 },
      ];
  const body = stack(...logs.map(sideLog));
  const bands = big ? [x0 + 4.5, x0 + len - 4] : [x0 + 4, x0 + len - 3.5];
  return stack(ropeBands(body, bands), body);
}

function woodAlong(big: boolean): Paint {
  const r = big ? 3.2 : 3.5;
  const step = r * 2 - 0.3;
  const rowH = r * 1.72;
  const bottom = big ? [-step, 0, step] : [-step / 2, step / 2];
  const top = big ? [-step / 2, step / 2] : [0];
  const ends: [number, number, number][] = [
    ...bottom.map((dx): [number, number, number] => [CX + dx - 0.6, B - r, r]),
    ...top.map((dx): [number, number, number] => [CX + dx - 0.6, B - r - rowH, r]),
  ];
  const faces = stack(...ends.map(([cx, cy, rr], i) => endLog(cx, cy, rr, i + 1)));
  return stack(faces, ropeLoop(ends, B - r - rowH / 2), faces);
}

// ---- gold ------------------------------------------------------------------------------------

const BURLAP = 0xb8935f;
const GOLD = 0xe2aa22;
const GOLD_LIGHT = 0xffdc6a;
const GOLD_DARK = 0x9a6a10;
const GLINT = 0xfff4a0;

/** Burlap: a lit ellipsoid with a coarse weave and folds gathered towards the neck. */
function burlap(nx: number, ny: number, nz: number, x: number, y: number): number {
  const lit = 0.58 + 0.52 * clamp01(nz * 0.7 - nx * 0.32 - ny * 0.36);
  const weave = (Math.floor(x / 2) + Math.floor(y / 2)) & 1 ? 1.035 : 0.965;
  const fold = ny < 0 ? 1 - 0.12 * Math.max(0, Math.sin(nx * 9)) * -ny : 1;
  return shade(BURLAP, lit * weave * fold);
}

/** A gold nugget: an irregular lit lump. */
function nugget(cx: number, cy: number, r: number, seed: number): Paint {
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const wob = 1 + 0.18 * Math.sin(Math.atan2(dy, dx) * 3 + seed);
    const d = Math.hypot(dx, dy) / (r * wob);
    if (d >= 1) return null;
    const lit = clamp01(0.55 - (dx + dy) / (2.2 * r));
    return d > 0.8 ? GOLD_DARK : lit > 0.75 ? GOLD_LIGHT : mix(GOLD_DARK, GOLD, 0.35 + lit);
  };
}

function goldSack(big: boolean, along: boolean): Paint {
  const rx = (big ? 7.2 : 6) * (along ? 0.86 : 1);
  const ry = big ? 6 : 5.2;
  const cy = B - ry;
  const lean = along ? -0.9 : 0;
  const neckY = cy - ry * 0.82;
  const tieY = neckY - 1.1;
  const mouthY = tieY - 1.6;
  const mx = CX + lean;
  const patchX = CX + (along ? -rx * 0.42 : rx * 0.38);
  const patchY = cy + ry * 0.3;
  const body: Paint = (x, y) => {
    const nx = (x - CX) / rx;
    const ny = (y - cy) / ry;
    const d = nx * nx + ny * ny;
    if (d >= 1) return null;
    if (Math.abs(x - patchX) < 1.8 && Math.abs(y - patchY + (x - patchX) * 0.15) < 1.5) {
      const edge = Math.abs(x - patchX) > 1.2 || Math.abs(y - patchY + (x - patchX) * 0.15) > 0.9;
      return edge ? (Math.floor(x + y) % 2 === 0 ? 0xeedcae : 0x5a3f22) : shade(0x7c5c32, 1.05 - ny * 0.2);
    }
    return burlap(nx, ny, Math.sqrt(1 - d), x, y);
  };
  // The gathered neck narrows from the shoulders up to the tie.
  const neck: Paint = (x, y) => {
    if (y < tieY || y > neckY + 1.5) return null;
    const t = (y - tieY) / (neckY + 1.5 - tieY);
    const half = 1.8 + t * 1.6;
    const nx = (x - mx - (1 - t) * lean * 0.3) / half;
    if (Math.abs(nx) >= 1) return null;
    return burlap(nx, -0.5, Math.sqrt(1 - nx * nx), x * 0.8, y);
  };
  const tie: Paint = (x, y) =>
    Math.abs(y - tieY) < 0.8 && Math.abs(x - mx) < 2.4 ? ((x + y) % 1.4 < 0.7 ? 0x4a2c14 : 0x7a5228) : null;
  // A flared frill above the tie, open at the top, spilling nuggets.
  const fr = big ? 3.9 : 3.3;
  const frill: Paint = (x, y) => {
    const fx = (x - mx) / fr;
    const fy = (y - mouthY) / 1.7;
    if (fx * fx + fy * fy >= 1) return null;
    const inner = ((x - mx) / (fr - 0.8)) ** 2 + ((y - mouthY + 0.5) / 0.9) ** 2 < 1;
    return inner ? 0x3c2a16 : burlap(fx, fy, 0.6, x, y);
  };
  const ng = big
    ? [
        nugget(mx - 1.6, mouthY - 0.9, 1.5, 1),
        nugget(mx + 1.3, mouthY - 1.1, 1.4, 2),
        nugget(mx - 0.1, mouthY - 2.3, 1.4, 3),
        nugget(mx + 2.6, mouthY - 0.2, 1.1, 4),
        nugget(mx - 2.9, mouthY - 0.1, 1.0, 5),
      ]
    : [nugget(mx - 1, mouthY - 0.9, 1.15, 1), nugget(mx + 1.1, mouthY - 1.2, 1.1, 2)];
  const gx = Math.floor(mx + (big ? 0.2 : 1.1));
  const gy = Math.floor(mouthY - (big ? 3.1 : 2.0));
  const glints = big
    ? pixels(
        [
          [gx, gy],
          [gx + 1, gy - 1],
          [Math.floor(mx - 2), Math.floor(mouthY - 1.5)],
        ],
        GLINT,
      )
    : pixels(
        [
          [gx, gy],
          [gx + 1, gy - 1],
        ],
        GLINT,
      );
  return stack(glints, ...ng, frill, tie, neck, body);
}

// ---- baskets ---------------------------------------------------------------------------------

const WICKER = 0xb57d3e;
const WICKER_LIGHT = 0xd8a35e;
const WICKER_DARK = 0x6e4520;

interface BasketShape {
  readonly topY: number;
  readonly topHalf: number;
  readonly bottomHalf: number;
}

function basketShape(big: boolean, along: boolean): BasketShape {
  const k = along ? 0.8 : 1;
  return {
    topY: B - (big ? 7 : 6.4),
    topHalf: (big ? 6.6 : 6) * k,
    bottomHalf: (big ? 4.8 : 4.4) * k,
  };
}

/** The wicker body and its rolled rim; the handle (berries only) arcs over, behind the heap. */
function basket(s: BasketShape, along: boolean, heapTop: number): { front: Paint; handle: Paint } {
  const { topY, topHalf, bottomHalf } = s;
  const front: Paint = (x, y) => {
    // Rolled rim: a flat ellipse band at the top.
    const rimE = ((x - CX) / (topHalf + 0.5)) ** 2 + ((y - topY) / 1.1) ** 2;
    if (rimE < 1) return (x * 0.8 + y) % 1.8 < 0.9 ? WICKER_LIGHT : WICKER;
    if (y < topY || y > B) return null;
    const t = (y - topY) / (B - topY);
    const half = topHalf + (bottomHalf - topHalf) * t;
    const round = t > 0.8 ? Math.sqrt(1 - ((t - 0.8) / 0.2) ** 2) * 0.4 + 0.6 : 1;
    const nx = (x - CX) / (half * round);
    if (Math.abs(nx) >= 1) return null;
    const row = Math.floor((B - y) / 1.55);
    const rowEdge = (B - y) % 1.55 < 0.42;
    const over = (Math.floor((x - CX + (row % 2) * 1.1) / 2.2) & 1) === 0;
    const side = 1.08 - nx * 0.24 - t * 0.12;
    const base = rowEdge ? WICKER_DARK : over ? WICKER_LIGHT : WICKER;
    return shade(base, side);
  };
  // The handle: upright hoop; seen end on (along) it is a narrow loop.
  const hr = topY - heapTop + 2.4;
  const hx = along ? 2.6 : topHalf - 0.6;
  const handle: Paint = (x, y) => {
    if (y > topY) return null;
    const dx = x - CX;
    const dy = y - topY;
    const e = Math.hypot(dx / hx, dy / hr);
    const grad = Math.hypot(dx / (hx * hx), dy / (hr * hr)) / Math.max(e, 0.001);
    return Math.abs(e - 1) / grad < 0.6 ? ((y * 1.3) % 1.6 < 0.8 ? WICKER : WICKER_DARK) : null;
  };
  return { front, handle };
}

/** Is (x, y) inside the heap dome over the basket rim? */
const inDome = (x: number, y: number, topY: number, rx: number, ry: number): boolean =>
  ((x - CX) / rx) ** 2 + ((y - topY) / ry) ** 2 < 1 && y <= topY + 0.6;

function berryBasket(big: boolean, along: boolean): Paint {
  const s = basketShape(big, along);
  const rx = s.topHalf - 0.2;
  const ry = big ? 4.6 : 3.1;
  const { front, handle } = basket(s, along, s.topY - ry);
  const berries: Paint[] = [];
  const grid = 2.1;
  for (let gy = 0; gy < 6; gy++)
    for (let gx = -4; gx <= 4; gx++) {
      const bx = CX + gx * grid + (gy % 2) * grid * 0.5 + (hash2(gx, gy, 11) - 0.5) * 0.7;
      const by = s.topY + 0.2 - gy * 1.55 + (hash2(gx, gy, 12) - 0.5) * 0.5;
      if (!inDome(bx, by, s.topY, rx, ry)) continue;
      const purple = hash2(gx, gy, 13 + (along ? 1 : 0)) < 0.38;
      const r = 1.2;
      berries.push((x, y) => {
        const dx = x - bx;
        const dy = y - by;
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1) return null;
        const hl = Math.hypot(dx + 0.45, dy + 0.45) < 0.42;
        if (hl) return purple ? 0xd9a8e0 : 0xffc4bc;
        const base = purple ? 0x5c2466 : 0xc8262c;
        return shade(base, d > 0.78 ? 0.62 : 1.05 - (dx + dy) * 0.18);
      });
    }
  // Back of the heap between the berries: deep shade.
  const heap: Paint = (x, y) => (inDome(x, y, s.topY, rx, ry) ? 0x3e1826 : null);
  const leaf = (cx: number, cy: number, rot: number): Paint => {
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    return (x, y) => {
      const u = ((x - cx) * c + (y - cy) * sn) / 2.6;
      const v = (-(x - cx) * sn + (y - cy) * c) / 1.25;
      if (Math.abs(u) >= 1) return null;
      const half = Math.sqrt(1 - u * u);
      if (Math.abs(v) >= half) return null;
      return Math.abs(v) < 0.2 ? 0xa8d47a : v < 0 ? 0x5a9a34 : 0x3d7424;
    };
  };
  const leaves = [leaf(CX - rx * 0.45, s.topY - ry * 0.62, -0.5), leaf(CX + rx * 0.5, s.topY - ry * 0.4, 0.6)];
  return stack(...leaves, ...berries, front, heap, handle);
}

const EAR = 0xe8bf48;
const EAR_LIGHT = 0xfbe083;
const EAR_DARK = 0xb98a2c;
const STRAW = 0xd3ab52;

function grainBasket(big: boolean, along: boolean): Paint {
  const s = basketShape(big, along);
  const rx = s.topHalf - 0.2;
  const ry = big ? 3.4 : 2.4;
  const reach = big ? 9.5 : 7.2;
  const { front } = basket(s, along, s.topY - reach);
  const n = big ? 7 : 5;
  const ears: Paint[] = [];
  const stalks: Paint[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    const ang = t * (along ? 1.2 : 1.55) + (hash2(i, 3, along ? 7 : 5) - 0.5) * 0.18;
    const bx = CX + t * rx * 1.1;
    const by = s.topY;
    const len = reach * (0.78 + 0.22 * hash2(i, 4, 9));
    const dxs = Math.sin(ang);
    const dys = -Math.cos(ang);
    const tipX = bx + dxs * len;
    const tipY = by + dys * len;
    stalks.push((x, y) => {
      const px = x - bx;
      const py = y - by;
      const along2 = px * dxs + py * dys;
      if (along2 < 0 || along2 > len - 2) return null;
      return Math.abs(px * dys - py * dxs) < 0.45 ? STRAW : null;
    });
    // The ear: a kernelled spindle at the stalk's tip.
    const ex = tipX - dxs * 1.6;
    const ey = tipY - dys * 1.6;
    ears.push((x, y) => {
      const px = x - ex;
      const py = y - ey;
      const a = px * dxs + py * dys;
      const side = px * dys - py * dxs;
      // Awns: fine bristles past the tip.
      if (a > 2.3 && a < 4.2 && Math.abs(Math.abs(side) - (a - 2.3) * 0.35) < 0.22) return EAR_DARK;
      const u = a / 2.5;
      const v = side / 0.9;
      if (u * u + v * v >= 1) return null;
      if (u * u + v * v > 0.7 && v > 0) return EAR_DARK;
      const kernel = (a + 3) % 1.05 < 0.5;
      return v < -0.25 ? EAR_LIGHT : kernel ? EAR : shade(EAR, 0.88);
    });
  }
  const heap: Paint = (x, y) => {
    if (!inDome(x, y, s.topY, rx, ry)) return null;
    const lit = 1.08 - (y - (s.topY - ry)) / (ry * 3) - (x - CX) / (rx * 5);
    return shade((Math.floor(x * 1.4) + Math.floor(y)) & 1 ? EAR : STRAW, lit);
  };
  return stack(...ears, front, heap, ...stalks);
}

// ---- fish ------------------------------------------------------------------------------------

/** A fish along `rot`, head forwards: dark back, silver flank, pale belly line, eye, a scale glint. */
function fish(cx: number, cy: number, half: number, h: number, rot: number): Paint {
  // A fish facing left is mirrored, not turned over: its dark back stays up.
  const flip = Math.cos(rot) < 0;
  const r = flip ? Math.PI - rot : rot;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return (x, y) => {
    const px = flip ? cx - x : x - cx;
    const py = y - cy;
    const u = (px * c + py * s) / half;
    const vy = -px * s + py * c;
    if (u < -1.38 || u > 1) return null;
    if (u < -0.9) {
      // Forked tail.
      const spread = (-u - 0.9) * h * 2.2;
      const fork = Math.abs(vy) < spread && !(u < -1.2 && Math.abs(vy) < spread * 0.35);
      return fork ? 0x55687a : null;
    }
    const prof = h * Math.pow(Math.max(0, 1 - ((u + 0.05) / 0.95) ** 2), 0.55);
    const v = vy / Math.max(prof, 0.001);
    if (Math.abs(v) >= 1) return null;
    if (Math.abs(v) > 0.82) return 0x2c3a46;
    const eye = Math.hypot((u - 0.7) * half, vy + h * 0.2);
    if (eye < 0.75) return eye < 0.3 && vy + h * 0.2 < 0 ? 0xffffff : 0x0e1216;
    if (Math.abs(u - 0.5) < 0.04 && v > -0.6) return 0x6d7f8c; // gill line
    if (Math.abs(v - 0.34) < 0.12) return 0xeef4f7; // belly line
    if (Math.hypot(u + 0.05, (v - 0.08) * 0.55) < 0.12) return 0xffffff; // scale glint
    if (v < 0) return mix(0x2c4052, 0x7d909e, clamp01((v + 1) / 1.0) ** 1.4);
    const scale = (Math.floor(u * half * 0.9) + Math.floor(v * 2)) & 1 ? 1.04 : 0.96;
    return shade(v > 0.55 ? 0xcdd6dc : 0xa2afb9, scale * (1.04 - v * 0.1));
  };
}

function fishHeap(big: boolean): Paint {
  const f = (dx: number, dy: number, half: number, rot: number): Paint => fish(CX + dx, B + dy, half, 2.3, rot);
  // Top fish first; the pile widens towards the bottom.
  return big
    ? stack(
        f(0.5, -10.6, 5.2, -0.42),
        f(-2.6, -7.4, 5.6, 0.3),
        f(3, -6.6, 5.4, 3.5),
        f(-3, -3.6, 5.8, 2.95),
        f(2.2, -2.5, 6, -0.1),
        f(-0.5, -4.8, 5.6, 0.12),
      )
    : stack(f(0.5, -6.4, 5.4, -0.38), f(-2, -2.6, 5.8, 0.08), f(2.6, -3.2, 5.4, 3.3));
}

// ---- cells ---------------------------------------------------------------------------------------

/** The painter of one strip cell. */
export function cellPainter(kind: LoadKind, size: LoadSize, view: LoadView): Paint {
  const big = size === 'big';
  const along = view === 'along';
  switch (kind) {
    case 'wood':
      return along ? woodAlong(big) : woodAcross(big);
    case 'gold':
      return goldSack(big, along);
    case 'berries':
      return berryBasket(big, along);
    case 'grain':
      return grainBasket(big, along);
    default:
      // The same heap in both views, mirrored so the two cells differ.
      return along ? mirror(fishHeap(big)) : fishHeap(big);
  }
}

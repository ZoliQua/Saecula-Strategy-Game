import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WIND } from '../config/visual';
import { bushNeedsPlainPath, bushQuad, cpuRotation, newTreeQuads, rotatedCorners, treeQuads, type BushLike, type FrameUv } from './forestSway';

const ATLAS: FrameUv = { u0: 0.2, v0: 0.5, u1: 0.3, v1: 0.95 };
const W = 52;
const H = 78;
const ORIGIN_Y = 0.9;
const LEFT = -0.5 * W;
const TOP = -ORIGIN_Y * H;

describe('treeQuads', () => {
  const quads = treeQuads(LEFT, TOP, W, H, ATLAS, ORIGIN_Y, 1);
  const all = quads.flat();

  it('gives two stacked quads (tl, bl, br, tr)', () => {
    expect(quads).toHaveLength(2);
    for (const q of quads) expect(q).toHaveLength(4);
  });

  it('keeps the base row (and the part below the trunk) still', () => {
    const [, bl, br] = quads[0]!;
    expect(bl.reach).toBe(0);
    expect(br.reach).toBe(0);
    expect(bl.y).toBeCloseTo(TOP + H, 9);
  });

  it('bends the top most, by zoom × originY × h', () => {
    const top = Math.max(...all.map((v) => v.reach));
    const [tl, , , tr] = quads[1]!;
    expect(tl.reach).toBeCloseTo(ORIGIN_Y * H, 9);
    expect(tr.reach).toBeCloseTo(ORIGIN_Y * H, 9);
    expect(top).toBeCloseTo(ORIGIN_Y * H, 9);
    expect(tl.y).toBeCloseTo(TOP, 9);
  });

  it('puts the split row at splitFrac of the crown height with splitFrac² of the top reach (quadratic bend)', () => {
    const [stl, , , str] = quads[0]!;
    const topReach = ORIGIN_Y * H;
    expect(stl.y).toBeCloseTo(-WIND.sway.splitFrac * ORIGIN_Y * H, 9);
    expect(stl.reach).toBeCloseTo(WIND.sway.splitFrac ** 2 * topReach, 9);
    expect(str.reach).toBeCloseTo(WIND.sway.splitFrac ** 2 * topReach, 9);
  });

  it('has no seam: the upper bottom equals the lower top', () => {
    const [ltl, , , ltr] = quads[0]!;
    const [, ubl, ubr] = quads[1]!;
    expect(ubl).toEqual(ltl);
    expect(ubr).toEqual(ltr);
  });

  it('samples inside the atlas frame (v from v0..v1, the split row included)', () => {
    for (const v of all) {
      expect(v.v).toBeGreaterThanOrEqual(Math.min(ATLAS.v0, ATLAS.v1));
      expect(v.v).toBeLessThanOrEqual(Math.max(ATLAS.v0, ATLAS.v1));
      expect([ATLAS.u0, ATLAS.u1]).toContain(v.u);
    }
    // The split row samples the row at the same height fraction of the frame.
    const split = quads[0]![0];
    const fracFromTop = (split.y - TOP) / H;
    expect(split.v).toBeCloseTo(ATLAS.v0 + (ATLAS.v1 - ATLAS.v0) * fracFromTop, 9);
  });

  it('x spans the sprite on every row (the shader does the shifting)', () => {
    for (const q of quads) {
      expect(q[0].x).toBe(LEFT);
      expect(q[1].x).toBe(LEFT);
      expect(q[2].x).toBe(LEFT + W);
      expect(q[3].x).toBe(LEFT + W);
    }
  });

  it('reach doubles with zoom (screen px)', () => {
    const z2 = treeQuads(LEFT, TOP, W, H, ATLAS, ORIGIN_Y, 2).flat();
    all.forEach((v, i) => expect(z2[i]!.reach).toBeCloseTo(v.reach * 2, 9));
  });

  it('writes into the scratch quads in place (no allocation per tree) and matches a fresh call', () => {
    const out = newTreeQuads();
    const verts = out.flat();
    // Dirty the scratch with another tree first: every field must be overwritten.
    treeQuads(3, -200, 11, 222, { u0: 0.9, v0: 0.1, u1: 0.95, v1: 0.2 }, 0.5, 3, out);
    const got = treeQuads(LEFT, TOP, W, H, ATLAS, ORIGIN_Y, 1, out);
    expect(got).toBe(out);
    got.flat().forEach((v, i) => expect(v).toBe(verts[i]));
    got.flat().forEach((v, i) => {
      const want = all[i]!;
      expect(v.x).toBeCloseTo(want.x, 12);
      expect(v.y).toBeCloseTo(want.y, 12);
      expect(v.u).toBe(want.u);
      expect(v.v).toBeCloseTo(want.v, 12);
      expect(v.reach).toBeCloseTo(want.reach, 12);
    });
  });

  it('the shared split row is two vertex objects, so mapping one quad in place leaves the other', () => {
    const out = newTreeQuads();
    treeQuads(LEFT, TOP, W, H, ATLAS, ORIGIN_Y, 1, out);
    expect(out[1][1]).not.toBe(out[0][0]);
    out[0][0].x = 999;
    expect(out[1][1].x).toBe(LEFT);
  });
});

describe('rotatedCorners / cpuRotation (the CPU fallback, unchanged)', () => {
  // The pre-M40 inline formula, copied as the oracle.
  const oldRot = (time: number, ph: number) => Math.sin(time * 0.0011 + ph) * 0.025 + Math.sin(time * 0.0031 + ph * 2) * 0.008;
  const oldCorners = (left: number, top: number, w: number, h: number, rot: number) => {
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const p = (lx: number, ly: number) => [lx * c - ly * sn, lx * sn + ly * c];
    return [p(left, top), p(left, top + h), p(left + w, top + h), p(left + w, top)];
  };

  it.each([
    [0, 0],
    [12_345, 1.7],
    [987_654, 5.9],
  ])('t=%s ph=%s matches the old expression', (t, ph) => {
    expect(cpuRotation(t, ph)).toBe(oldRot(t, ph));
    const got = rotatedCorners(LEFT, TOP, W, H, cpuRotation(t, ph));
    const want = oldCorners(LEFT, TOP, W, H, oldRot(t, ph));
    got.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(want[i]![0]!, 12);
      expect(p[1]).toBeCloseTo(want[i]![1]!, 12);
    });
  });
});

describe('bushQuad', () => {
  const uv: FrameUv = { u0: 0, v0: 0, u1: 1, v1: 1 };
  const w = 30;
  const h = 20;

  it('bends the top only, by zoom × h × bushScale', () => {
    const [tl, bl, br, tr] = bushQuad(w, h, 0.5, 0.85, uv, false, 1.5);
    expect(bl.reach).toBe(0);
    expect(br.reach).toBe(0);
    expect(tl.reach).toBeCloseTo(1.5 * h * WIND.sway.bushScale, 9);
    expect(tr.reach).toBeCloseTo(1.5 * h * WIND.sway.bushScale, 9);
    expect(tl.y).toBeCloseTo(-0.85 * h, 9);
    expect(bl.y).toBeCloseTo(0.15 * h, 9);
    expect(tl.x).toBeCloseTo(-0.5 * w, 9);
    expect(tr.x).toBeCloseTo(0.5 * w, 9);
    expect([tl.u, tl.v, br.u, br.v]).toEqual([0, 0, 1, 1]);
  });

  it('flipX mirrors the texcoords and keeps the reach on the top vertices', () => {
    const [tl, bl, br, tr] = bushQuad(w, h, 0.3, 0.85, uv, true, 1);
    expect(tl.u).toBe(1);
    expect(tr.u).toBe(0);
    expect(bl.u).toBe(1);
    expect(br.u).toBe(0);
    expect(tl.reach).toBeGreaterThan(0);
    expect(tr.reach).toBeGreaterThan(0);
    expect(bl.reach).toBe(0);
    expect(br.reach).toBe(0);
    // Like Phaser's batchSprite: the rect stays where the unflipped one is (mirrored about its centre).
    expect(tl.x).toBeCloseTo(-0.3 * w, 9);
    expect(tr.x).toBeCloseTo(0.7 * w, 9);
    const plain = bushQuad(w, h, 0.3, 0.85, uv, false, 1);
    plain.forEach((v, i) => expect(v.x).toBeCloseTo([tl, bl, br, tr][i]!.x, 9));
  });
});

describe('bushNeedsPlainPath', () => {
  const base: BushLike = {
    isCropped: false,
    flipY: false,
    rotation: 0,
    scaleX: 0.5,
    scaleY: 0.5,
    hasPostPipeline: false,
    preFX: null,
    frame: { x: 0, y: 0, customPivot: false },
  };

  it('keeps an untrimmed, unrotated, positively scaled bush on the sway path', () => {
    expect(bushNeedsPlainPath(base)).toBe(false);
    expect(bushNeedsPlainPath({ ...base, preFX: { list: [] } })).toBe(false);
  });

  it.each<[string, Partial<BushLike>]>([
    ['crop', { isCropped: true }],
    ['flipY', { flipY: true }],
    ['rotation', { rotation: 0.1 }],
    ['negative scaleX', { scaleX: -0.5 }],
    ['negative scaleY', { scaleY: -0.5 }],
    ['post FX', { hasPostPipeline: true }],
    ['pre FX', { preFX: { list: [{}] } }],
    ['trimmed frame x', { frame: { x: 2, y: 0, customPivot: false } }],
    ['trimmed frame y', { frame: { x: 0, y: 3, customPivot: false } }],
    ['custom pivot', { frame: { x: 0, y: 0, customPivot: true } }],
  ])('routes %s to the plain Image path', (_n, patch) => {
    expect(bushNeedsPlainPath({ ...base, ...patch })).toBe(true);
  });
});

it('forestSway.ts is pure (no Phaser)', () => {
  const src = readFileSync(join(__dirname, 'forestSway.ts'), 'utf8');
  expect(src).not.toMatch(/from ['"]phaser['"]/);
});

import { describe, expect, it, vi } from 'vitest';
import { WIND } from '../../../config/visual';
import { swayLightsActive, writeSwayQuad, type SwayTarget, type SwayVert } from './swayQuad';

const COMPONENTS = 7;

function fakeTarget(capacity = 60) {
  const buf = new ArrayBuffer(capacity * COMPONENTS * 4);
  const t = {
    vertexViewF32: new Float32Array(buf),
    vertexViewU32: new Uint32Array(buf),
    vertexCount: 0,
    currentUnit: 0,
    vertexCapacity: capacity,
    currentShader: { vertexComponentCount: COMPONENTS },
    currentBatch: null as { start: number; count: number } | null,
    shouldFlush(n: number) {
      return this.vertexCount + n > this.vertexCapacity;
    },
    flush: vi.fn(function (this: { vertexCount: number; currentBatch: unknown }) {
      this.vertexCount = 0;
      this.currentBatch = null;
    }),
    setTexture2D: vi.fn(function (this: { currentBatch: unknown; vertexCount: number; currentUnit: number }) {
      this.currentUnit = 3;
      this.currentBatch = { start: this.vertexCount, count: 0 };
      return 3;
    }),
    onBatch: vi.fn(),
  };
  return t;
}

/** Vertex `i` of the buffer as [x, y, u, v, texId, tintEffect, tint]. */
function vertex(t: ReturnType<typeof fakeTarget>, i: number): number[] {
  const o = i * COMPONENTS;
  return [...Array.from(t.vertexViewF32.slice(o, o + 6)), t.vertexViewU32[o + 6]!];
}

const tl: SwayVert = { x: 0, y: 0, u: 0.1, v: 0.2, reach: 30 };
const bl: SwayVert = { x: 0, y: 40, u: 0.1, v: 0.6, reach: 0 };
const br: SwayVert = { x: 20, y: 40, u: 0.5, v: 0.6, reach: -1 };
const tr: SwayVert = { x: 20, y: 0, u: 0.5, v: 0.2, reach: 12.5 };

describe('writeSwayQuad (M40)', () => {
  it('writes 6 vertices in 0-1-2 / 0-2-3 order, tags only bending vertices', () => {
    const t = fakeTarget();
    const go = {};
    writeSwayQuad(t as SwayTarget, go, tl, bl, br, tr, 0xff00ff00, 1.75, 'tex');
    expect(t.vertexCount).toBe(6);
    const order = [tl, bl, br, tl, br, tr];
    order.forEach((s, i) => {
      const [x, y, u, v, texId, effect, tint] = vertex(t, i);
      expect([x, y]).toEqual([s.x, s.y]);
      expect(u).toBeCloseTo(s.u, 6);
      expect(v).toBeCloseTo(s.v, 6);
      expect(tint).toBe(0xff00ff00);
      if (s.reach > 0) {
        expect(effect).toBeCloseTo(WIND.tag + s.reach, 5);
        expect(texId).toBe(1.75);
      } else {
        expect(effect).toBe(0);
        expect(texId).toBe(3);
      }
    });
    expect(t.setTexture2D).toHaveBeenCalledWith('tex', go);
    expect(t.onBatch).toHaveBeenCalledTimes(1);
    expect(t.onBatch).toHaveBeenCalledWith(go);
    expect(t.currentBatch!.count).toBe(6);
  });

  it('appends after existing vertices and advances the batch count', () => {
    const t = fakeTarget();
    writeSwayQuad(t as SwayTarget, {}, tl, bl, br, tr, 1, 0, 'tex');
    writeSwayQuad(t as SwayTarget, {}, tl, bl, br, tr, 2, 0, 'tex');
    expect(t.vertexCount).toBe(12);
    expect(t.currentBatch!.count).toBe(12);
    expect(t.setTexture2D).toHaveBeenCalledTimes(1);
    expect(vertex(t, 6)[6]).toBe(2);
    // The second quad reuses the bound unit.
    expect(vertex(t, 7)[4]).toBe(3);
  });

  it('flushes a full buffer first', () => {
    const t = fakeTarget(8);
    writeSwayQuad(t as SwayTarget, {}, tl, bl, br, tr, 1, 0, 'tex');
    expect(t.flush).not.toHaveBeenCalled();
    writeSwayQuad(t as SwayTarget, {}, tl, bl, br, tr, 1, 0, 'tex');
    expect(t.flush).toHaveBeenCalledTimes(1);
    expect(t.vertexCount).toBe(6);
    expect(t.currentBatch!.count).toBe(6);
  });

  it('after the flush, the texture is re-bound with the game object (its normal map)', () => {
    const t = fakeTarget(8);
    const go = { id: 'tree' };
    writeSwayQuad(t as SwayTarget, go, tl, bl, br, tr, 1, 0, 'tex');
    t.setTexture2D.mockClear();
    writeSwayQuad(t as SwayTarget, go, tl, bl, br, tr, 1, 0, 'tex');
    expect(t.flush).toHaveBeenCalledTimes(1);
    expect(t.setTexture2D).toHaveBeenCalledTimes(1);
    expect(t.setTexture2D).toHaveBeenCalledWith('tex', go);
  });

  it('writes nothing while the lights are off, like LightPipeline.batchSprite', () => {
    const t = { ...fakeTarget(), lightsActive: false };
    expect(swayLightsActive(t)).toBe(false);
    expect(swayLightsActive({})).toBe(true);
    writeSwayQuad(t as SwayTarget, {}, tl, bl, br, tr, 1, 0, 'tex');
    expect(t.vertexCount).toBe(0);
    expect(t.onBatch).not.toHaveBeenCalled();
  });
});

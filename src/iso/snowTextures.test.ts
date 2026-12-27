import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { SNOW_OVERLAY } from '../config/visual';
import type { RoofPolygon } from './art/lighting/roofFaces';
import { N_UP } from './art/lighting/viewSpace';

class FakeCanvas {
  constructor(readonly tag: string) {}
}
(globalThis as Record<string, unknown>).HTMLCanvasElement = FakeCanvas;
(globalThis as Record<string, unknown>).HTMLImageElement = class {};

/** Fake jobs take `UNITS` steps to finish (one per allowed unit of work). */
const UNITS = 3;
const paint = vi.fn((_src: unknown, roofs: readonly RoofPolygon[]) => {
  if (roofs.length === 0) return null;
  let left = UNITS;
  const job = {
    step: (more: () => boolean) => {
      let first = true;
      while (left > 0 && (first || more())) {
        first = false;
        left--;
      }
      return left === 0;
    },
  };
  return { canvas: new FakeCanvas('snow'), job };
});
vi.mock('./art/snowOverlayArt', () => ({
  beginSnowOverlay: (src: unknown, roofs: readonly RoofPolygon[]) => paint(src, roofs),
  finishSnowOverlay: (p: { canvas: unknown }) => p.canvas,
}));

const { snowOverlayTexture, releaseSnowFor, releaseAllSnow, snowKeyFor, snowOverlayCount } = await import('./snowTextures');

/** A budget of `n` units of work. */
function units(n: number): { more: () => boolean; asked: () => number } {
  let asked = 0;
  return {
    more: () => {
      asked++;
      return asked <= n;
    },
    asked: () => asked,
  };
}

interface FakeTexture {
  source: unknown;
  dataSource: unknown[];
  getSourceImage(): unknown;
}

/** removed: each removed key with the dataSource it still had at removal. */
function fakeHost() {
  const map = new Map<string, FakeTexture>();
  const removed: Array<{ key: string; dataSource: unknown[] }> = [];
  const make = (source: unknown, dataSource: unknown[] = []): FakeTexture => ({ source, dataSource, getSourceImage: () => source });
  const textures = {
    exists: (k: string) => map.has(k),
    get: (k: string) => map.get(k)!,
    remove: (k: string) => {
      removed.push({ key: k, dataSource: map.get(k)?.dataSource ?? [] });
      map.delete(k);
    },
    addCanvas: (k: string, canvas: unknown) => map.set(k, make(canvas)),
  };
  const addBase = (key: string): void => {
    map.set(key, make(new FakeCanvas(key), [{ normal: key }]));
  };
  return { host: { textures } as unknown as Pick<Phaser.Scene, 'textures'>, map, removed, addBase };
}

const ROOFS: RoofPolygon[] = [{ pts: [[0, 0], [4, 0], [4, 4]], n: N_UP }];
const none = new Set<string>();

beforeEach(() => {
  paint.mockClear();
  releaseAllSnow(fakeHost().host);
});

describe('snowOverlayTexture', () => {
  it('team variants share one overlay, which borrows the base normal map', () => {
    const { host, map, addBase } = fakeHost();
    addBase('house~a');
    const k1 = snowOverlayTexture(host, 'house~a@p1', ROOFS, none);
    const k2 = snowOverlayTexture(host, 'house~a@p2', ROOFS, none);
    expect(k1).toBe('snow~house~a');
    expect(k2).toBe(k1);
    expect(snowKeyFor('house~a@p3')).toBe(k1);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(map.get('snow~house~a')!.dataSource).toEqual([{ normal: 'house~a' }]);
  });

  it('beyond the cap drops the least recently used overlay not in use', () => {
    const { host, map, addBase } = fakeHost();
    const keys = Array.from({ length: SNOW_OVERLAY.max + 1 }, (_, i) => `lru~${i}`);
    keys.forEach(addBase);
    const inUse = new Set<string>(['snow~lru~1']);
    for (const k of keys) snowOverlayTexture(host, k, ROOFS, inUse);
    expect(map.has('snow~lru~0')).toBe(false);
    expect(map.has('snow~lru~1')).toBe(true);
    expect(map.has(`snow~lru~${SNOW_OVERLAY.max}`)).toBe(true);
  });

  it('releasing the source drops the overlay, detached from the borrowed normal map first', () => {
    const { host, map, removed, addBase } = fakeHost();
    addBase('rel~a');
    snowOverlayTexture(host, 'rel~a@p2', ROOFS, none);
    releaseSnowFor(host, 'rel~a@p2');
    expect(map.has('snow~rel~a')).toBe(true);
    releaseSnowFor(host, 'rel~a');
    expect(map.has('snow~rel~a')).toBe(false);
    expect(removed).toEqual([{ key: 'snow~rel~a', dataSource: [] }]);
    // The base's own normal source is untouched.
    expect(map.get('rel~a')!.dataSource).toEqual([{ normal: 'rel~a' }]);
  });

  it('paints nothing without the budget, and never reads a bare silhouette back', () => {
    const { host, addBase } = fakeHost();
    addBase('bud~a');
    expect(snowOverlayTexture(host, 'bud~a', ROOFS, none, () => false)).toBeNull();
    expect(paint).not.toHaveBeenCalled();
    addBase('bare~a');
    const b = units(10);
    expect(snowOverlayTexture(host, 'bare~a', [], none, b.more)).toBeNull();
    // The bare check is charged like any other unit of work.
    expect(b.asked()).toBe(1);
    expect(snowOverlayTexture(host, 'bare~a', [], none, b.more)).toBeNull();
    expect(paint).not.toHaveBeenCalled();
  });

  it('spreads a paint over frames, one budget at a time, and finishes it', () => {
    const { host, map, addBase } = fakeHost();
    addBase('slow~a');
    // Frame 1: the read-back, then one unit of the job (always at least one).
    expect(snowOverlayTexture(host, 'slow~a', ROOFS, none, units(1).more)).toBeNull();
    expect(paint).toHaveBeenCalledTimes(1);
    expect(snowOverlayTexture(host, 'slow~a', ROOFS, none, units(1).more)).toBeNull();
    expect(map.has('snow~slow~a')).toBe(false);
    // A roomy frame finishes it without starting over.
    expect(snowOverlayTexture(host, 'slow~a', ROOFS, none, units(10).more)).toBe('snow~slow~a');
    expect(paint).toHaveBeenCalledTimes(1);
    expect(map.has('snow~slow~a')).toBe(true);
  });

  it('releasing all drops every overlay and paint in progress (no snow texture left for summer)', () => {
    const { host, map, removed, addBase } = fakeHost();
    for (const k of ['all~a', 'all~b', 'all~c']) addBase(k);
    snowOverlayTexture(host, 'all~a', ROOFS, none);
    snowOverlayTexture(host, 'all~b@p2', ROOFS, none);
    snowOverlayTexture(host, 'all~c', ROOFS, none, units(1).more);
    expect(snowOverlayCount()).toBe(2);
    releaseAllSnow(host);
    expect(snowOverlayCount()).toBe(0);
    expect(map.has('snow~all~a') || map.has('snow~all~b')).toBe(false);
    expect(removed.every((r) => r.dataSource.length === 0)).toBe(true);
    // The base textures and their normal maps are untouched.
    expect(map.get('all~a')!.dataSource).toEqual([{ normal: 'all~a' }]);
    // The half-done paint is gone too: it starts over.
    snowOverlayTexture(host, 'all~c', ROOFS, none);
    expect(paint).toHaveBeenCalledTimes(4);
  });

  it('is null when the source texture is missing', () => {
    const { host } = fakeHost();
    expect(snowOverlayTexture(host, 'gone~a', ROOFS, none)).toBeNull();
  });
});

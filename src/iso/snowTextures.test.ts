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

const paint = vi.fn((_src: unknown, roofs: readonly RoofPolygon[]) => (roofs.length > 0 ? new FakeCanvas('snow') : null));
vi.mock('./art/snowOverlayArt', () => ({ paintSnowOverlay: (src: unknown, roofs: readonly RoofPolygon[]) => paint(src, roofs) }));

const { snowOverlayTexture, releaseSnowFor, snowKeyFor } = await import('./snowTextures');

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

  it('paints nothing without the budget, and nothing twice for a bare silhouette', () => {
    const { host, addBase } = fakeHost();
    addBase('bud~a');
    expect(snowOverlayTexture(host, 'bud~a', ROOFS, none, false)).toBeNull();
    expect(paint).not.toHaveBeenCalled();
    addBase('bare~a');
    expect(snowOverlayTexture(host, 'bare~a', [], none)).toBeNull();
    expect(snowOverlayTexture(host, 'bare~a', [], none)).toBeNull();
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it('is null when the source texture is missing', () => {
    const { host } = fakeHost();
    expect(snowOverlayTexture(host, 'gone~a', ROOFS, none)).toBeNull();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { SCAFFOLD } from '../config/visual';

class FakeCanvas {
  width = 0;
  height = 0;
  constructor(readonly tag: string) {}
  getContext() {
    return { createImageData: () => ({ data: { set: () => undefined } }), putImageData: () => undefined };
  }
}
(globalThis as Record<string, unknown>).HTMLCanvasElement = FakeCanvas;
(globalThis as Record<string, unknown>).HTMLImageElement = class {};

vi.mock('./art/canvas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./art/canvas')>()),
  makeCanvas: (w: number, h: number) => {
    const canvas = new FakeCanvas('scaffold');
    canvas.width = w;
    canvas.height = h;
    const ctx = { drawImage: () => undefined, clearRect: () => undefined, getImageData: () => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) };
    return { canvas, ctx };
  },
  registerCanvas: (host: { textures: { addCanvas(k: string, c: unknown): void } }, key: string, canvas: unknown) => host.textures.addCanvas(key, canvas),
}));

/** Fake jobs take `UNITS` steps to finish (one per allowed unit of work). */
const UNITS = 3;
const jobs = vi.fn();
vi.mock('./art/scaffoldArt', () => ({
  ScaffoldJob: class {
    private left = UNITS;
    constructor() {
      jobs();
    }
    step(more: () => boolean): boolean {
      while (this.left > 0 && more()) this.left--;
      return this.left === 0;
    }
    pixels(): Uint8ClampedArray {
      return new Uint8ClampedArray(0);
    }
  },
}));

const { scaffoldTexture, scaffoldKeyFor, releaseScaffoldFor, releaseAllScaffold, scaffoldOverlayCount } = await import('./scaffoldTextures');

function fakeHost() {
  const map = new Map<string, unknown>();
  const textures = {
    exists: (k: string) => map.has(k),
    get: (k: string) => ({ getSourceImage: () => map.get(k) }),
    remove: (k: string) => map.delete(k),
    addCanvas: (k: string, c: unknown) => map.set(k, c),
  };
  const addBase = (key: string): void => {
    const c = new FakeCanvas(key);
    c.width = 120;
    c.height = 200;
    map.set(key, c);
  };
  return { host: { textures } as unknown as Pick<Phaser.Scene, 'textures'>, map, addBase };
}

const none = new Set<string>();
/** Paints an overlay to completion. */
const paintAll = (host: Pick<Phaser.Scene, 'textures'>, key: string, inUse: ReadonlySet<string> = none) => scaffoldTexture(host, key, 3, inUse);

beforeEach(() => {
  jobs.mockClear();
  releaseAllScaffold(fakeHost().host);
});

describe('scaffold overlay textures (M41)', () => {
  it('shares one overlay between team variants and paints it once', () => {
    const { host, addBase, map } = fakeHost();
    addBase('barracks~a');
    expect(paintAll(host, 'barracks~a@p2')).toBe(scaffoldKeyFor('barracks~a'));
    expect(paintAll(host, 'barracks~a@p3')).toBe('scaffold~barracks~a');
    expect(jobs).toHaveBeenCalledTimes(1);
    expect(map.has('scaffold~barracks~a')).toBe(true);
    expect(scaffoldOverlayCount()).toBe(1);
  });

  it('paints under the budget, keeping the paint pending between frames', () => {
    const { host, addBase } = fakeHost();
    addBase('house~a');
    let n = 0;
    const two = () => ++n <= 2;
    expect(scaffoldTexture(host, 'house~a', 2, none, two)).toBeNull();
    n = 0;
    expect(scaffoldTexture(host, 'house~a', 2, none, () => ++n <= 10)).toBe('scaffold~house~a');
    expect(jobs).toHaveBeenCalledTimes(1);
  });

  it('keeps at most SCAFFOLD.max overlays, never dropping one in use', () => {
    const { host, addBase, map } = fakeHost();
    const keys = Array.from({ length: SCAFFOLD.max + 3 }, (_, i) => `b${i}~a`);
    for (const k of keys) addBase(k);
    const inUse = new Set(['scaffold~b0~a']);
    for (const k of keys) paintAll(host, k, inUse);
    expect(scaffoldOverlayCount()).toBe(SCAFFOLD.max);
    expect(map.has('scaffold~b0~a')).toBe(true);
    expect(map.has('scaffold~b1~a')).toBe(false);
    expect(map.has(`scaffold~${keys.at(-1)}`)).toBe(true);
  });

  it('drops an overlay whose source is gone on the next prune', () => {
    const { host, addBase, map } = fakeHost();
    addBase('a~x');
    addBase('b~x');
    paintAll(host, 'a~x');
    map.delete('a~x');
    paintAll(host, 'b~x');
    expect(map.has('scaffold~a~x')).toBe(false);
    expect(scaffoldOverlayCount()).toBe(1);
  });

  it('releaseScaffoldFor drops the base overlay but ignores team variants', () => {
    const { host, addBase, map } = fakeHost();
    addBase('tc~a');
    paintAll(host, 'tc~a');
    releaseScaffoldFor(host, 'tc~a@p2');
    expect(map.has('scaffold~tc~a')).toBe(true);
    releaseScaffoldFor(host, 'tc~a');
    expect(map.has('scaffold~tc~a')).toBe(false);
    expect(scaffoldOverlayCount()).toBe(0);
  });

  it('releaseAllScaffold drops every overlay and every paint in progress', () => {
    const { host, addBase, map } = fakeHost();
    addBase('a~x');
    addBase('b~x');
    paintAll(host, 'a~x');
    let n = 0;
    expect(scaffoldTexture(host, 'b~x', 3, none, () => ++n <= 2)).toBeNull();
    releaseAllScaffold(host);
    expect(map.has('scaffold~a~x')).toBe(false);
    expect(scaffoldOverlayCount()).toBe(0);
    // The pending paint is gone: the next request starts a fresh job.
    paintAll(host, 'b~x');
    expect(jobs).toHaveBeenCalledTimes(3);
  });
});

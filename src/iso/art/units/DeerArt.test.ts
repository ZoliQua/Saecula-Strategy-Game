import { beforeAll, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { installRecordingCanvas } from '../testing/recordingCanvas.testkit';
import { PAINTED_HEADINGS } from './layout';

// DeerArt needs Phaser only for the WebGL renderer check.
vi.mock('phaser', () => ({ default: { Renderer: { WebGL: { WebGLRenderer: class {} } } } }));

interface Upload {
  tex: object;
  x: number;
  y: number;
}

/** Fake WebGL context: records which texture each texSubImage2D lands in and where. */
function fakeGl(uploads: Upload[]) {
  let bound: object | null = null;
  return {
    TEXTURE0: 0,
    TEXTURE_2D: 1,
    TEXTURE_BINDING_2D: 2,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 3,
    UNPACK_FLIP_Y_WEBGL: 4,
    RGBA: 5,
    UNSIGNED_BYTE: 6,
    activeTexture: () => undefined,
    getParameter: () => bound,
    pixelStorei: () => undefined,
    bindTexture: (_t: number, tex: object | null) => {
      bound = tex;
    },
    texSubImage2D: (_t: number, _l: number, x: number, y: number) => {
      if (bound) uploads.push({ tex: bound, x, y });
    },
  };
}

async function fakeScene(webgl = true, uploads: Upload[] = []) {
  const PhaserMod = (await import('phaser')).default as unknown as { Renderer: { WebGL: { WebGLRenderer: new () => object } } };
  const textures = new Map<string, { frames: number; dataSource: unknown[]; source: unknown[] }>();
  const tm = {
    exists: (k: string) => textures.has(k),
    remove: (k: string) => textures.delete(k),
    get: (k: string) => textures.get(k)!,
    create: (k: string) => {
      const t = {
        frames: 0,
        dataSource: [] as unknown[],
        source: [{ glTexture: { webGLTexture: { key: k } } }] as unknown[],
        add() {
          t.frames++;
          return { setTrim: () => undefined };
        },
        setDataSource() {
          t.dataSource = [{ glTexture: { webGLTexture: { key: `${k}~normal` } } }];
        },
      };
      textures.set(k, t);
      return t;
    },
  };
  const renderer = webgl ? Object.assign(new PhaserMod.Renderer.WebGL.WebGLRenderer(), { gl: fakeGl(uploads) }) : {};
  return { scene: { textures: tm, game: { renderer } } as unknown as Phaser.Scene, textures };
}

describe('deer art, baked on first sighting (M38)', () => {
  beforeAll(() => installRecordingCanvas());

  it('is null on the canvas renderer', async () => {
    const { deerArt } = await import('./DeerArt');
    const { scene, textures } = await fakeScene(false);
    expect(deerArt(scene)).toBeNull();
    expect(textures.size).toBe(0);
  });

  it('paints graze 0 of every heading and variant at once, the rest under the budget, and releases its textures', async () => {
    const { deerArt, pumpDeerArt, readyDeerFrame, releaseDeerArt, deerFramesLeft, DEER_KEY } = await import('./DeerArt');
    const { deerFrameIndex } = await import('./deerSheet');
    const uploads: Upload[] = [];
    const { scene, textures } = await fakeScene(true, uploads);
    // The first sighting is spread over several calls within the budget; until then nothing is registered.
    let art = deerArt(scene, 2);
    let calls = 1;
    for (; !art && calls < 500; calls++) {
      expect(textures.size).toBe(0);
      art = deerArt(scene, 2);
    }
    expect(calls).toBeGreaterThan(1);
    expect(art).not.toBeNull();
    if (!art) return;
    expect(textures.get(DEER_KEY)?.frames).toBe(140);
    expect(textures.get(DEER_KEY)?.dataSource).toHaveLength(1);
    expect(textures.has(`${DEER_KEY}#shadow`)).toBe(true);
    expect(textures.has(`${DEER_KEY}#team`)).toBe(false);
    expect(art.painted.reduce((a, b) => a + b, 0)).toBe(10);
    for (const stag of [true, false]) {
      for (let slot = 0; slot < PAINTED_HEADINGS.length; slot++) {
        const run = deerFrameIndex(stag, slot, 'run', 4);
        expect(readyDeerFrame(run)).toBe(deerFrameIndex(stag, slot, 'graze', 0));
      }
    }
    // The texture removed elsewhere comes back from the kept canvases, without repainting.
    textures.delete(DEER_KEY);
    expect(deerArt(scene)).toBe(art);
    expect(art.painted.reduce((a, b) => a + b, 0)).toBe(10);
    expect(uploads).toHaveLength(0);
    for (let n = 0; n < 2000 && deerFramesLeft() > 0; n++) pumpDeerArt(scene, 50);
    expect(deerFramesLeft()).toBe(0);
    // Every frame painted after registration is uploaded into the albedo (x, y), the half normal map (x / 2) and the shadow (x / 4).
    const { deerGeometry } = await import('./deerSheet');
    const at = (key: string) => uploads.filter((u) => (u.tex as { key: string }).key === key);
    expect(at(DEER_KEY)).toHaveLength(130);
    const first = at(DEER_KEY)[0]!;
    const rect = deerGeometry().frames.find((r) => r.x === first.x && r.y === first.y);
    expect(rect).toBeDefined();
    expect(at(`${DEER_KEY}~normal`)[0]).toMatchObject({ x: first.x / 2, y: first.y / 2 });
    expect(at(`${DEER_KEY}#shadow`)[0]).toMatchObject({ x: first.x / 4, y: first.y / 4 });
    const k = deerFrameIndex(false, 3, 'run', 4);
    expect(readyDeerFrame(k)).toBe(k);
    releaseDeerArt(scene);
    expect(textures.size).toBe(0);
    expect(readyDeerFrame(k)).toBe(deerFrameIndex(false, 3, 'graze', 0));
  });
});

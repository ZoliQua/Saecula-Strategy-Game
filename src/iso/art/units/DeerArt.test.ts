import { beforeAll, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { installRecordingCanvas } from '../testing/recordingCanvas.testkit';
import { PAINTED_HEADINGS } from './layout';

// DeerArt needs Phaser only for the WebGL renderer check.
vi.mock('phaser', () => ({ default: { Renderer: { WebGL: { WebGLRenderer: class {} } } } }));

async function fakeScene(webgl = true) {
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
        source: [{}],
        add() {
          t.frames++;
          return { setTrim: () => undefined };
        },
        setDataSource(c: unknown) {
          t.dataSource = [c];
        },
      };
      textures.set(k, t);
      return t;
    },
  };
  const renderer = webgl ? new PhaserMod.Renderer.WebGL.WebGLRenderer() : {};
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
    const { scene, textures } = await fakeScene();
    const art = deerArt(scene);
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
    for (let n = 0; n < 2000 && deerFramesLeft() > 0; n++) pumpDeerArt(scene, 50);
    expect(deerFramesLeft()).toBe(0);
    const k = deerFrameIndex(false, 3, 'run', 4);
    expect(readyDeerFrame(k)).toBe(k);
    releaseDeerArt(scene);
    expect(textures.size).toBe(0);
    expect(readyDeerFrame(k)).toBe(deerFrameIndex(false, 3, 'graze', 0));
  });
});

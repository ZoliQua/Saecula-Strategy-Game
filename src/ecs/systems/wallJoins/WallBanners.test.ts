import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FLAGS } from '../../../config/visual';

vi.mock('../../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go }));
vi.mock('../../../iso/art/flagArt', () => ({ flagFrame: (row: number, f: number) => row * 8 + f }));
vi.mock('../../../iso/art/walls/paintWall', () => ({ wallBannerAnchor: () => [0, -20] }));
vi.mock('../../../iso/art/walls/wallPiece', () => ({ pieceHasPost: () => true }));

const { WallBanners } = await import('./WallBanners');
const { tickFlagClock } = await import('../../../iso/flagOverlay');
const { setSceneWind } = await import('../../../iso/art/lighting/sceneWind');

interface Img {
  poses: number;
  frame: number;
  visible: boolean;
  [m: string]: unknown;
}

function setup() {
  const images: Img[] = [];
  const scene = {
    add: {
      image: () => {
        const img: Img = { poses: 0, frame: -1, visible: true };
        const chain = () => img;
        for (const m of ['setOrigin', 'setTint', 'setScale', 'setRotation', 'setDepth', 'setAlpha', 'destroy']) img[m] = chain;
        img.setPosition = () => (img.poses++, img);
        img.setFrame = (f: number) => ((img.frame = f), img);
        img.setVisible = (v: boolean) => ((img.visible = v), img);
        images.push(img);
        return img;
      },
    },
    cameras: { main: { width: 800, height: 600, zoom: 1, scrollX: 0, scrollY: 0 } },
  } as unknown as Phaser.Scene;
  setSceneWind(scene, { strength: 0.6, dir: { x: 1, y: 0 } });
  return { scene, images, banners: new WallBanners(scene) };
}

const post = (x: number, y: number) => ({ x, y, depth: 3, alpha: 1 }) as unknown as Phaser.GameObjects.Sprite;

describe('WallBanners (M41)', () => {
  it('a banner in view waves on the scene flag clock', () => {
    const { scene, images, banners } = setup();
    const owner = {};
    const frames = new Set<number>();
    for (let i = 0; i < 40; i++) {
      tickFlagClock(scene, 50);
      banners.beginFrame();
      banners.sync(owner, post(400, 300), 1, 1, 'hungarian', 0xff0000, true);
      frames.add(images[0]!.frame);
    }
    expect(images[0]!.poses).toBe(40);
    expect(frames.size).toBeGreaterThan(2);
  });

  it('a banner outside the view + margin is posed once (calm) and then held', () => {
    const { scene, images, banners } = setup();
    const owner = {};
    const far = post(800 + FLAGS.viewMarginPx + 50, 300);
    for (let i = 0; i < 20; i++) {
      tickFlagClock(scene, 50);
      banners.beginFrame();
      banners.sync(owner, far, 1, 1, 'hungarian', 0xff0000, true);
    }
    expect(images[0]!.poses).toBe(1);
    expect(images[0]!.visible).toBe(true);
    // Scrolled into view: it waves again.
    (scene.cameras.main as { scrollX: number }).scrollX = 500;
    // Same frame: the view taken at beginFrame still holds it off view.
    banners.sync(owner, far, 1, 1, 'hungarian', 0xff0000, true);
    expect(images[0]!.poses).toBe(1);
    banners.beginFrame();
    banners.sync(owner, far, 1, 1, 'hungarian', 0xff0000, true);
    expect(images[0]!.poses).toBe(2);
  });

  it('takes the camera view once per frame, not per banner', async () => {
    const live = await import('../../../iso/liveView');
    const spy = vi.spyOn(live, 'liveView');
    const { banners } = setup();
    banners.beginFrame();
    for (let i = 0; i < 10; i++) banners.sync({}, post(100 + i * 10, 300), 1, 1, 'hungarian', 0xff0000, true);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('a hidden banner is not posed', () => {
    const { images, banners } = setup();
    banners.sync({}, post(400, 300), 1, 1, 'hungarian', 0xff0000, false);
    expect(images[0]!.poses).toBe(0);
    expect(images[0]!.visible).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { TRACKS } from '../../../config/visualTracks';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go, LightManager: { of: () => null } }));
vi.mock('../../../iso/art/trailArt', () => ({ TRAIL_KEYS: { prints: 'trail_prints' }, PRINT_FRAME: { foot: 0, hoof: 1, wheel: 2, deer: 3 } }));

const { PrintLayer } = await import('./PrintLayer');

interface Fake {
  visible: boolean;
  alpha: number;
  [k: string]: unknown;
}
function fakeScene() {
  const images: Fake[] = [];
  const image = (): Fake => {
    const i: Fake = { visible: true, alpha: 1 };
    for (const m of ['setScale', 'setDepth', 'setFrame', 'setPosition', 'setRotation', 'setActive', 'clearMask', 'destroy']) i[m] = () => i;
    i.setVisible = (v: boolean) => ((i.visible = v), i);
    i.setAlpha = (a: number) => ((i.alpha = a), i);
    return i;
  };
  return { images, scene: { add: { image: () => (images.push(image()), images[images.length - 1]) } } as unknown as Phaser.Scene };
}

describe('PrintLayer', () => {
  it('hides a print whose tile turned unseen on the next fog re-check, and shows it again once seen', () => {
    let seen = true;
    const { images, scene } = fakeScene();
    const layer = new PrintLayer(scene, { isVisible: () => seen });
    layer.spawn(0, 'foot', { tx: 3, ty: 3, side: 1 }, { x: 1, y: 0 });
    const img = images[0]!;
    seen = false;
    layer.update(100);
    expect(img.visible).toBe(true); // not a re-check frame
    layer.recheck = true;
    layer.update(200);
    expect(img.visible).toBe(false);
    expect(layer.count).toBe(1); // still ageing
    seen = true;
    layer.update(300);
    expect(img.visible).toBe(true);
  });

  it('a wheel leaves both ruts; prints expire after lifeMs and keep their age at a paused clock', () => {
    const { images, scene } = fakeScene();
    const layer = new PrintLayer(scene, { isVisible: () => true });
    layer.spawn(0, 'wheel', { tx: 3, ty: 3, side: 1 }, { x: 1, y: 0 });
    expect(layer.count).toBe(2);
    layer.update(TRACKS.lifeMs * 0.9);
    const a = images[0]!.alpha;
    layer.update(TRACKS.lifeMs * 0.9);
    expect(images[0]!.alpha).toBe(a);
    expect(a).toBeLessThan(TRACKS.alpha);
    layer.update(TRACKS.lifeMs);
    expect(layer.count).toBe(0);
  });

  it('under pool pressure the oldest print fades out, so the recycled one is already gone', () => {
    const { images, scene } = fakeScene();
    const layer = new PrintLayer(scene, { isVisible: () => true });
    for (let i = 0; i < TRACKS.max; i++) layer.spawn(i, 'foot', { tx: 3, ty: 3, side: 1 }, { x: 1, y: 0 });
    layer.update(TRACKS.max); // all young: trackAlpha alone would give TRACKS.alpha
    expect(images[images.length - 1]!.alpha).toBe(TRACKS.alpha); // the newest is untouched
    // The oldest has faded to 0 and is released (hidden) at once; the next ones are nearly gone.
    expect(images[0]!.visible).toBe(false);
    expect(layer.count).toBe(TRACKS.max - 1);
    expect(images[1]!.alpha).toBeLessThan(0.02);
    const mid = images[Math.floor(TRACKS.max * (1 - TRACKS.pressureFrom) / 2)]!.alpha;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(TRACKS.alpha);
    layer.spawn(TRACKS.max, 'foot', { tx: 3, ty: 3, side: 1 }, { x: 1, y: 0 });
    expect(layer.count).toBe(TRACKS.max); // the freed slot is reused, nothing recycled while bright
  });
});

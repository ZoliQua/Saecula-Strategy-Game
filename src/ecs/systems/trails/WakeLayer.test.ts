import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { TRACKS } from '../../../config/visualTracks';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go, LightManager: { of: () => null } }));
vi.mock('../../../iso/art/trailArt', () => ({ TRAIL_KEYS: { foam: 'trail_foam', spray: 'trail_spray' } }));

const { WakeLayer, wakeArm } = await import('./WakeLayer');

interface Fake {
  visible: boolean;
  alpha: number;
  x: number;
  y: number;
  [k: string]: unknown;
}
function fakeScene() {
  const images: Fake[] = [];
  const image = (): Fake => {
    const i: Fake = { visible: true, alpha: 1, x: 0, y: 0 };
    for (const m of ['setOrigin', 'setDepth', 'setScale', 'setRotation', 'setTint', 'setActive', 'clearMask', 'destroy', 'setFrame']) i[m] = () => i;
    i.setVisible = (v: boolean) => ((i.visible = v), i);
    i.setAlpha = (a: number) => ((i.alpha = a), i);
    i.setPosition = (x: number, y: number) => ((i.x = x), (i.y = y), i);
    return i;
  };
  const emitter = new Proxy({}, { get: () => () => emitter });
  return {
    images,
    scene: { add: { image: () => (images.push(image()), images[images.length - 1]), particles: () => emitter } } as unknown as Phaser.Scene,
  };
}

/** On-screen half-angle of the V: the drift against the ship's own travel. */
function halfAngle(dir: { x: number; y: number }, speed: number): number {
  const a = wakeArm(dir, 1, speed);
  return (Math.atan2(Math.hypot(a.driftX, a.driftY) * 1000, speed) * 180) / Math.PI;
}

describe('WakeLayer (M39)', () => {
  it('opens the V at the same half-angle whatever the speed and heading', () => {
    for (const dir of [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: Math.SQRT1_2, y: Math.SQRT1_2 }])
      for (const speed of [20, 60, 140]) expect(halfAngle(dir, speed)).toBeCloseTo(TRACKS.wake.halfAngleDeg, 5);
  });

  it('the two arms drift to opposite sides and turn back from the heading', () => {
    const dir = { x: 1, y: 0 };
    const l = wakeArm(dir, 1, 60);
    const r = wakeArm(dir, -1, 60);
    expect(Math.sign(l.driftY)).toBe(-Math.sign(r.driftY));
    // Pointing backward (x < 0) and outward by the half-angle.
    expect(Math.cos(l.rotation)).toBeLessThan(0);
    expect((Math.abs(Math.atan(Math.tan(l.rotation))) * 180) / Math.PI).toBeCloseTo(TRACKS.wake.halfAngleDeg, 5);
  });

  it('checks fog at spawn, caps the live arms and expires them after lifeMs', () => {
    const { scene, images } = fakeScene();
    const layer = new WakeLayer(scene, { isVisible: (tx) => tx !== 9 });
    layer.mark(0, 0, 0, { x: 1, y: 0 }, 60, 1, 1, 0xffffff, { tx: 9, ty: 0 });
    expect(images.slice(0, 2).every((i) => !i.visible)).toBe(true);
    for (let i = 0; i < TRACKS.wake.max; i++) layer.mark(i, 0, 0, { x: 1, y: 0 }, 60, 1, 1, 0xffffff, { tx: 1, ty: 0 });
    expect(layer.count).toBe(TRACKS.wake.max);
    layer.update(TRACKS.wake.max + TRACKS.wake.lifeMs);
    expect(layer.count).toBe(0);
  });

  it('a stopped ship (speed 0) drops arms that do not drift', () => {
    const a = wakeArm({ x: 1, y: 0 }, 1, 0);
    expect(Math.hypot(a.driftX, a.driftY)).toBe(0);
  });

  it('under pool pressure the oldest foam fades out before it is recycled', () => {
    const { images, scene } = fakeScene();
    const layer = new WakeLayer(scene, { isVisible: () => true });
    const marks = TRACKS.wake.max / 2; // two arms each
    for (let i = 0; i < marks; i++) layer.mark(0, 0, 0, { x: 1, y: 0 }, 20, 1, 1, 0xffffff, { tx: 1, ty: 1 });
    layer.update(0);
    expect(images[1]!.alpha).toBeLessThan(0.02); // the oldest arms are nearly gone
    expect(images[images.length - 1]!.alpha).toBeGreaterThan(0.5); // the newest are untouched
  });
});

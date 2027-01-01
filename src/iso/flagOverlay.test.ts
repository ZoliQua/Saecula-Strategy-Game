import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FLAGS } from '../config/visual';
import { flagRate } from '../game/flagWave';

vi.mock('./art/lighting/LightManager', () => ({ lit: <T>(go: T) => go }));
vi.mock('./art/flagArt', () => ({ flagFrame: (row: number, f: number) => row * 8 + f }));

const { setSceneWind } = await import('./art/lighting/sceneWind');
const { FlagOverlay, flagClock, tickFlagClock } = await import('./flagOverlay');

interface FakeImage {
  x: number;
  y: number;
  frame: number;
  tint: number | null;
  visible: boolean;
  active: boolean;
  scaleX: number;
  destroyed: boolean;
  [m: string]: unknown;
}

function fakeImage(): FakeImage {
  const img: FakeImage = { x: 0, y: 0, frame: 0, tint: null, visible: true, active: true, scaleX: 1, destroyed: false };
  const chain = (): FakeImage => img;
  for (const m of ['setOrigin', 'setRotation', 'setDepth', 'setAlpha']) img[m] = chain;
  img.setPosition = (x: number, y: number) => ((img.x = x), (img.y = y), img);
  img.setFrame = (f: number) => ((img.frame = f), img);
  img.setTint = (c: number) => ((img.tint = c), img);
  img.setScale = (sx: number) => ((img.scaleX = sx), img);
  img.setVisible = (v: boolean) => ((img.visible = v), img);
  img.setActive = (v: boolean) => ((img.active = v), img);
  img.destroy = () => {
    img.destroyed = true;
  };
  return img;
}

function setup() {
  const images: FakeImage[] = [];
  const scene = {
    add: {
      image: () => {
        const i = fakeImage();
        images.push(i);
        return i;
      },
    },
  } as unknown as Phaser.Scene;
  return { scene, images, overlay: new FlagOverlay(scene) };
}

const A = { id: 'a' };
const B = { id: 'b' };
const sprite = { x: 100, y: 200, flipX: false, scaleX: 0.5, scaleY: 0.5, depth: 7, alpha: 1 };
const anchors = [
  { dx: -10, dy: -40, big: true },
  { dx: 12, dy: -30, big: false },
];

describe('flag clock', () => {
  it('advances the wave by flagRate × dt in a fixed wind, and clamps a long step', () => {
    const scene = {};
    setSceneWind(scene, { strength: 0.5, dir: { x: 1, y: 0 } });
    tickFlagClock(scene, 50);
    expect(flagClock(scene).wave).toBeCloseTo(0.05 * flagRate(0.5, 1), 9);
    const a = {};
    const b = {};
    for (const s of [a, b]) setSceneWind(s, { strength: 0.5, dir: { x: 1, y: 0 } });
    tickFlagClock(a, 5000);
    tickFlagClock(b, FLAGS.maxStepMs);
    expect(FLAGS.maxStepMs).toBe(100);
    expect(flagClock(a).wave).toBeCloseTo(flagClock(b).wave, 9);
    expect(flagClock(a).tSec).toBeCloseTo(0.1, 9);
  });

  it('hands out one clock object per scene, updated in place, with the current wind', () => {
    const scene = {};
    const c = flagClock(scene);
    tickFlagClock(scene, 40);
    expect(flagClock(scene)).toBe(c);
    expect(c.tSec).toBeCloseTo(0.04, 9);
    setSceneWind(scene, { strength: 0.9, dir: { x: 0, y: 1 } });
    expect(flagClock(scene).wind.strength).toBe(0.9);
  });

  it('starts at wave 0 with the scene wind', () => {
    const scene = {};
    setSceneWind(scene, { strength: 0.3, dir: { x: 0, y: 1 } });
    expect(flagClock(scene)).toMatchObject({ wave: 0, tSec: 0, wind: { strength: 0.3 } });
  });
});

describe('FlagOverlay', () => {
  it('makes one tinted cloth per anchor at the anchor offsets (scaled by the sprite)', () => {
    const { overlay, images } = setup();
    overlay.attach(B, sprite, anchors, 0xaa3311);
    overlay.pose(B, true, true);
    expect(images).toHaveLength(2);
    expect(images.every((i) => i.tint === 0xaa3311 && i.visible)).toBe(true);
    expect([images[0]?.x, images[0]?.y]).toEqual([90, 160]);
    expect([images[1]?.x, images[1]?.y]).toEqual([112, 170]);
    expect(images[1]!.frame).toBeGreaterThanOrEqual(8);
    expect(overlay.count()).toEqual({ shown: 2, waving: 2 });
  });

  it('mirrors dx on a flipped sprite and follows a squashed sprite', () => {
    const { overlay, images } = setup();
    overlay.attach(B, { ...sprite, flipX: true, scaleY: 0.25 }, anchors, 1);
    overlay.pose(B, true, true);
    expect([images[0]?.x, images[0]?.y]).toEqual([110, 180]);
  });

  it('hides every cloth when not shown', () => {
    const { overlay, images } = setup();
    overlay.attach(B, sprite, anchors, 1);
    overlay.pose(B, true, true);
    overlay.pose(B, false, true);
    expect(images.every((i) => !i.visible)).toBe(true);
    expect(overlay.count()).toEqual({ shown: 0, waving: 0 });
  });

  it('keeps a still cloth on frame 0 and calm, whatever the clock does', () => {
    const { overlay, images, scene } = setup();
    setSceneWind(scene, { strength: 1, dir: { x: 1, y: 0 } });
    overlay.attach(B, sprite, anchors, 1);
    for (let i = 0; i < 20; i++) {
      tickFlagClock(scene, 37);
      overlay.pose(B, true, false);
      expect(images.map((im) => im.frame)).toEqual([0, 8]);
      expect(images[0]!.scaleX).toBeCloseTo(FLAGS.stretch.calm / 2, 9);
    }
    expect(overlay.count()).toEqual({ shown: 2, waving: 0 });
  });

  it('re-poses a still cloth only when its sprite moved or changed depth or alpha', () => {
    const { overlay, images } = setup();
    const s = { ...sprite };
    overlay.attach(B, s, anchors, 1);
    overlay.pose(B, true, false);
    const moves: number[] = [];
    const setPos = images[0]!.setPosition as (x: number, y: number) => FakeImage;
    images[0]!.setPosition = (x: number, y: number) => (moves.push(x), setPos(x, y));
    overlay.pose(B, true, false);
    expect(moves).toHaveLength(0);
    s.x = 140;
    overlay.pose(B, true, false);
    expect(images[0]!.x).toBe(130);
    s.depth = 9;
    overlay.pose(B, true, false);
    s.alpha = 0.5;
    overlay.pose(B, true, false);
    overlay.pose(B, true, false);
    expect(moves).toHaveLength(3);
  });

  it('re-poses a still cloth when its sprite changes scale or flips, and not again after', () => {
    const { overlay, images } = setup();
    const s = { ...sprite };
    overlay.attach(B, s, anchors, 1);
    overlay.pose(B, true, false);
    let moves = 0;
    const setPos = images[0]!.setPosition as (x: number, y: number) => FakeImage;
    images[0]!.setPosition = (x: number, y: number) => (moves++, setPos(x, y));
    s.scaleX = 0.25;
    overlay.pose(B, true, false);
    s.scaleY = 0.25;
    overlay.pose(B, true, false);
    s.flipX = true;
    overlay.pose(B, true, false);
    for (let i = 0; i < 5; i++) overlay.pose(B, true, false);
    expect(moves).toBe(3);
    // Hidden then shown again: posed once more.
    overlay.pose(B, false, false);
    overlay.pose(B, true, false);
    expect(moves).toBe(4);
  });

  it('waves through frames as the clock runs', () => {
    const { overlay, images, scene } = setup();
    setSceneWind(scene, { strength: 1, dir: { x: 1, y: 0 } });
    overlay.attach(B, sprite, anchors, 1);
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      tickFlagClock(scene, 33);
      overlay.pose(B, true, true);
      seen.add(images[0]!.frame);
    }
    expect(seen.size).toBeGreaterThan(4);
  });

  it('returns the images to the pool on detach and reuses them', () => {
    const { overlay, images } = setup();
    overlay.attach(A, sprite, anchors, 1);
    overlay.detach(A);
    expect(images.every((i) => !i.visible && !i.active)).toBe(true);
    overlay.attach(B, sprite, anchors, 2);
    expect(images).toHaveLength(2);
    expect(images.every((i) => i.tint === 2)).toBe(true);
    overlay.destroy();
    expect(images.every((i) => i.destroyed)).toBe(true);
  });
});

import { World } from 'miniplex';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { Entity } from '../../components';

const released = vi.fn();
const asked: string[] = [];
vi.mock('../../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go }));
vi.mock('../../../iso/damageTextures', () => ({ showsTexture: () => false }));
vi.mock('../../../iso/buildingTextures', () => ({ BUILDING_LIGHT: new Map(), isWonderStageKey: () => false }));
vi.mock('../../../iso/snowTextures', () => ({
  releaseAllSnow: () => released(),
  snowOverlayTexture: (_h: unknown, key: string, _r: unknown, _u: unknown, more: () => boolean) => {
    asked.push(key);
    return more() ? `snow~${key}` : null;
  },
}));

const { BuildingSnow } = await import('./BuildingSnow');

interface FakeImage {
  texture: { key: string };
  destroyed: boolean;
  visible: boolean;
  [m: string]: unknown;
}

function fakeImage(): FakeImage {
  const img: FakeImage = { texture: { key: '__DEFAULT' }, destroyed: false, visible: true, alpha: 1, mask: null };
  const chain = (): FakeImage => img;
  for (const m of ['setActive', 'setOrigin', 'setFlipX', 'setDisplaySize', 'setPosition', 'setRotation', 'setDepth', 'setAlpha', 'clearMask']) img[m] = chain;
  img.setVisible = (v: boolean) => ((img.visible = v), img);
  img.setTexture = (k: string) => ((img.texture = { key: k }), img);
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
    cameras: { main: { worldView: { x: -500, y: -500, right: 500, bottom: 500 } } },
    textures: {},
  } as unknown as Phaser.Scene;
  const world = new World<Entity>();
  const sprite = { texture: { key: 'house~a' }, visible: true, x: 0, y: 0, displayWidth: 64, displayHeight: 64, originX: 0.5, originY: 1, flipX: false, rotation: 0, depth: 5, alpha: 1 };
  for (let i = 0; i < 3; i++) world.add({ building: { type: 'house' }, sprite } as unknown as Entity);
  return { snow: new BuildingSnow(scene, world as never), world, images };
}

beforeEach(() => {
  released.mockClear();
  asked.length = 0;
});

describe('BuildingSnow', () => {
  it('does nothing at amount 0: no overlay asked for, no image made', () => {
    const { snow, world, images } = setup();
    snow.sync(0);
    snow.update(world as never);
    expect(asked).toEqual([]);
    expect(images).toEqual([]);
  });

  it('shows an overlay per visible building in winter, and frees every image and texture when the snow is gone', () => {
    const { snow, world, images } = setup();
    snow.sync(0.8);
    snow.update(world as never);
    expect(images.length).toBe(3);
    expect(images.every((i) => i.visible && i.texture.key === 'snow~house~a')).toBe(true);
    snow.sync(0);
    expect(images.every((i) => i.destroyed)).toBe(true);
    expect(released).toHaveBeenCalledTimes(1);
    // Snow again later: fresh images.
    snow.sync(0.5);
    snow.update(world as never);
    expect(images.length).toBe(6);
  });

  it('frees the overlay textures at teardown', () => {
    const { snow, world } = setup();
    snow.sync(1);
    snow.update(world as never);
    snow.destroy();
    expect(released).toHaveBeenCalledTimes(1);
  });
});

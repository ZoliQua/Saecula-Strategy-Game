import { World } from 'miniplex';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { SCAFFOLD } from '../../../config/visual';
import type { Entity } from '../../components';
import { ghostCrop, scaffoldCrop } from './scaffoldLook';

const released = vi.fn();
vi.mock('../../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go }));
vi.mock('../../../iso/damageTextures', () => ({ showsTexture: (img: { texture: { key: string } }, _t: unknown, key: string) => img.texture.key === key }));
vi.mock('../../../iso/buildingTextures', () => ({ BUILDING_LIGHT: new Map(), isWonderStageKey: (k: string) => k.startsWith('wonder_stage') }));
vi.mock('../../../iso/scaffoldTextures', () => ({
  releaseAllScaffold: () => released(),
  scaffoldKeyFor: (key: string) => `scaffold~${key}`,
  scaffoldTexture: (_h: unknown, key: string) => `scaffold~${key}`,
}));

const { BuildingScaffold } = await import('./BuildingScaffold');

interface FakeImage {
  texture: { key: string };
  frame: { width: number; height: number };
  crop: number[] | null;
  tint: number | null;
  alpha: number;
  depth: number;
  visible: boolean;
  destroyed: boolean;
  [m: string]: unknown;
}

function fakeImage(): FakeImage {
  const img: FakeImage = { texture: { key: '__DEFAULT' }, frame: { width: 1, height: 1 }, crop: null, tint: null, alpha: 1, depth: 0, visible: true, destroyed: false, mask: null };
  const chain = (): FakeImage => img;
  for (const m of ['setActive', 'setOrigin', 'setFlipX', 'setDisplaySize', 'setPosition', 'setRotation', 'clearMask']) img[m] = chain;
  img.setVisible = (v: boolean) => ((img.visible = v), img);
  img.setAlpha = (a: number) => ((img.alpha = a), img);
  img.setDepth = (d: number) => ((img.depth = d), img);
  img.setTexture = (k: string) => {
    img.texture = { key: k };
    img.frame = k.startsWith('scaffold~') ? { width: 60, height: 100 } : { width: 120, height: 200 };
    return img;
  };
  img.setCrop = (...a: number[]) => ((img.crop = a.length ? a : null), img);
  img.setTintFill = (t: number) => ((img.tint = t), img);
  img.clearTint = () => ((img.tint = null), img);
  img.destroy = () => {
    img.destroyed = true;
  };
  return img;
}

type Site = Entity & { underConstruction?: { elapsed: number; totalTime: number }; dying?: unknown };

/** Overlay keys the fake texture manager no longer has. */
const gone = new Set<string>();

function setup(type = 'barracks', key = 'barracks~a') {
  const images: FakeImage[] = [];
  const scene = {
    add: {
      image: () => {
        const i = fakeImage();
        images.push(i);
        return i;
      },
    },
    cameras: { main: { width: 1000, height: 1000, zoom: 1, scrollX: -500, scrollY: -500 } },
    textures: { exists: (k: string) => !gone.has(k) },
  } as unknown as Phaser.Scene;
  const world = new World<Entity>();
  const sprite = { texture: { key }, frame: { width: 120, height: 200 }, visible: true, x: 0, y: 0, displayWidth: 60, displayHeight: 100, originX: 0.5, originY: 1, flipX: false, rotation: 0, depth: 5, alpha: 0.8 };
  const e = world.add({ building: { type, footprint: { width: 3, height: 3 } }, sprite, underConstruction: { elapsed: 50, totalTime: 100 } } as unknown as Entity) as Site;
  return { sys: new BuildingScaffold(scene, world as never), world, images, e, sprite, scene };
}

const shown = (images: FakeImage[]) => images.filter((i) => i.visible && i.texture.key !== '__DEFAULT');

beforeEach(() => {
  released.mockClear();
  gone.clear();
});

describe('BuildingScaffold', () => {
  it('shows a scaffold cropped to the work front and a ghost of the unbuilt rows', () => {
    const { sys, world, images } = setup();
    sys.update(world as never, 0);
    const [scaffold, ghost] = shown(images);
    const c = scaffoldCrop(200, 0.5);
    expect(scaffold!.texture.key).toBe('scaffold~barracks~a');
    expect(scaffold!.crop).toEqual([0, c.y, 60, c.h]);
    expect(scaffold!.depth).toBeCloseTo(5 + SCAFFOLD.depth);
    expect(scaffold!.alpha).toBeCloseTo(0.8);
    const g = ghostCrop(200, 0.5);
    expect(ghost!.texture.key).toBe('barracks~a');
    expect(ghost!.crop).toEqual([0, 0, 120, g.h]);
    expect(ghost!.tint).toBe(SCAFFOLD.ghost.tint);
    expect(ghost!.alpha).toBe(SCAFFOLD.ghost.alpha);
    expect(sys.stats()).toEqual({ scaffolds: 1, ghosts: 1 });
  });

  it('gives walls, farms and Wonder stages none', () => {
    for (const [type, key] of [
      ['wall', 'wall~a'],
      ['farm', 'farm~a'],
      ['wonder', 'wonder_stage~1'],
      ['barracks', 'wonder_stage~2'],
    ] as const) {
      const { sys, world, images } = setup(type, key);
      sys.update(world as never, 0);
      expect(shown(images)).toEqual([]);
    }
  });

  it('releases at once when the site dies', () => {
    const { sys, world, images, e } = setup();
    sys.update(world as never, 0);
    world.addComponent(e, 'dying', { ttlMs: 500 } as never);
    sys.update(world as never, 16);
    expect(shown(images)).toEqual([]);
    expect(sys.stats()).toEqual({ scaffolds: 0, ghosts: 0 });
  });

  it('keeps the full scaffold after completion and fades it out, then frees the textures', () => {
    const { sys, world, images, e, sprite } = setup();
    sys.update(world as never, 1000);
    world.removeComponent(e, 'underConstruction');
    sprite.alpha = 1;
    sys.update(world as never, 1100);
    let [scaffold] = shown(images);
    expect(scaffold!.crop).toEqual([0, scaffoldCrop(200, 1).y, 60, scaffoldCrop(200, 1).h]);
    expect(scaffold!.alpha).toBeCloseTo(1);
    expect(sys.stats()).toEqual({ scaffolds: 1, ghosts: 0 });
    sys.update(world as never, 1100 + SCAFFOLD.fadeOutMs / 2);
    [scaffold] = shown(images);
    expect(scaffold!.alpha).toBeCloseTo(0.5);
    sys.update(world as never, 1100 + SCAFFOLD.fadeOutMs);
    expect(shown(images)).toEqual([]);
    expect(released).not.toHaveBeenCalled();
    sys.update(world as never, 1100 + 3 * SCAFFOLD.fadeOutMs);
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('swaps the overlay when the building is re-skinned mid-build', () => {
    const { sys, world, images, sprite } = setup();
    sys.update(world as never, 0);
    sprite.texture = { key: 'barracks~b' };
    sys.update(world as never, 16);
    const keys = shown(images).map((i) => i.texture.key);
    expect(keys).toContain('scaffold~barracks~b');
    expect(keys).toContain('barracks~b');
    expect(keys).not.toContain('scaffold~barracks~a');
  });

  it('shows nothing while switched off, and frees everything', () => {
    const { sys, world, images } = setup();
    sys.update(world as never, 0);
    sys.setDevEnabled(false);
    expect(images.every((i) => i.destroyed)).toBe(true);
    expect(released).toHaveBeenCalledTimes(1);
    sys.update(world as never, 16);
    expect(sys.stats()).toEqual({ scaffolds: 0, ghosts: 0 });
    sys.setDevEnabled(true);
    sys.update(world as never, 32);
    expect(sys.stats()).toEqual({ scaffolds: 1, ghosts: 1 });
  });

  it('releases a site removed from the world', () => {
    const { sys, world, images, e } = setup();
    sys.update(world as never, 0);
    world.remove(e);
    expect(shown(images)).toEqual([]);
    expect(sys.stats()).toEqual({ scaffolds: 0, ghosts: 0 });
  });

  it('keeps the pool and overlays while a site rises off view, frees them once none rises', () => {
    const { sys, world, e, sprite } = setup();
    sys.update(world as never, 0);
    sprite.x = 5000;
    for (let t = 16; t <= 4 * SCAFFOLD.fadeOutMs; t += 16) sys.update(world as never, t);
    expect(released).not.toHaveBeenCalled();
    // Finished off view: nothing rises any more, so the textures go after the fade time.
    world.removeComponent(e, 'underConstruction' as never);
    const done = 4 * SCAFFOLD.fadeOutMs;
    for (let t = done; t <= done + 2 * SCAFFOLD.fadeOutMs; t += 16) sys.update(world as never, t);
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('culls against the live camera view (scroll and zoom), not last frame\'s worldView', () => {
    const { sys, world, images, sprite, scene } = setup();
    sprite.x = 1400;
    sys.update(world as never, 0);
    expect(shown(images)).toEqual([]);
    const cam = scene.cameras.main as unknown as { scrollX: number };
    cam.scrollX = 600;
    sys.update(world as never, 16);
    expect(sys.stats()).toEqual({ scaffolds: 1, ghosts: 1 });
  });

  it('releases a site that leaves the view and shows it again on return', () => {
    const { sys, world, images, sprite } = setup();
    sys.update(world as never, 0);
    sprite.x = 5000;
    sys.update(world as never, 16);
    expect(shown(images)).toEqual([]);
    sprite.x = 0;
    sys.update(world as never, 32);
    expect(sys.stats()).toEqual({ scaffolds: 1, ghosts: 1 });
  });

  it('drops a fading scaffold when the building is re-skinned (age-up) or its overlay is pruned', () => {
    for (const change of ['reskin', 'pruned'] as const) {
      const { sys, world, images, e, sprite } = setup();
      sys.update(world as never, 0);
      world.removeComponent(e, 'underConstruction');
      sys.update(world as never, 16);
      expect(sys.stats().scaffolds).toBe(1);
      if (change === 'reskin') sprite.texture = { key: 'barracks~a2' };
      else gone.add('scaffold~barracks~a');
      sys.update(world as never, 32);
      expect(shown(images)).toEqual([]);
      expect(sys.stats().scaffolds).toBe(0);
    }
  });
});

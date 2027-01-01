import { World } from 'miniplex';
import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { Entity } from '../../components';

const LIGHT = new Map<string, { flags: Array<{ dx: number; dy: number; big: boolean }> }>();
vi.mock('../../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go }));
vi.mock('../../../iso/art/flagArt', () => ({ flagFrame: (row: number, f: number) => row * 8 + f }));
vi.mock('../../../iso/buildingTextures', () => ({ BUILDING_LIGHT: LIGHT, isWonderStageKey: (k: string) => k.startsWith('wonder_stage') }));
vi.mock('../../../config/visual', async (orig) => {
  const real = await orig<typeof import('../../../config/visual')>();
  return { ...real, FLAGS: { ...real.FLAGS, maxInView: 1 } };
});

const { BuildingFlags } = await import('./BuildingFlags');

interface FakeImage {
  visible: boolean;
  tint: number | null;
  x: number;
  [m: string]: unknown;
}

function setup() {
  const images: FakeImage[] = [];
  const scene = {
    add: {
      image: () => {
        const img: FakeImage = { visible: true, tint: null, x: 0 };
        const chain = () => img;
        for (const m of ['setOrigin', 'setRotation', 'setDepth', 'setAlpha', 'setFrame', 'setScale', 'setActive', 'destroy']) img[m] = chain;
        img.setPosition = (x: number) => ((img.x = x), img);
        img.setTint = (c: number) => ((img.tint = c), img);
        img.setVisible = (v: boolean) => ((img.visible = v), img);
        images.push(img);
        return img;
      },
    },
    cameras: { main: { width: 1000, height: 1000, zoom: 1, scrollX: -500, scrollY: -500 } },
  } as unknown as Phaser.Scene;
  const world = new World<Entity>();
  return { scene, world, images, flags: new BuildingFlags(scene, world as never) };
}

function building(world: World<Entity>, key: string, extra: Partial<Entity> = {}, at = { x: 0, y: 0 }) {
  const sprite = { texture: { key }, visible: true, ...at, flipX: false, scaleX: 0.5, scaleY: 0.5, depth: 3, alpha: 1, displayWidth: 64, displayHeight: 64 };
  return world.add({ building: { type: 'town_center' }, owner: { playerId: 1 }, sprite, ...extra } as unknown as Entity);
}

LIGHT.set('tc1', { flags: [{ dx: 0, dy: -30, big: true }] });
LIGHT.set('tc2', { flags: [{ dx: 5, dy: -40, big: true }, { dx: -5, dy: -40, big: false }] });
LIGHT.set('wonder_stage2', { flags: [{ dx: 0, dy: -50, big: true }] });

const shown = (images: FakeImage[]) => images.filter((i) => i.visible).length;

describe('BuildingFlags', () => {
  it('a finished, visible building flies its cloths', () => {
    const { world, images, flags } = setup();
    building(world, 'tc1');
    flags.update(world as never);
    expect(shown(images)).toBe(1);
    expect(images[0]?.tint).not.toBeNull();
    expect(flags.stats()).toEqual({ shown: 1, waving: 1 });
  });

  it('a rising site shows none, a Wonder stage does', () => {
    const { world, images, flags } = setup();
    building(world, 'tc1', { underConstruction: { elapsed: 1, totalTime: 10 } } as Partial<Entity>);
    building(world, 'wonder_stage2', { underConstruction: { elapsed: 1, totalTime: 10 } } as Partial<Entity>);
    flags.update(world as never);
    expect(shown(images)).toBe(1);
  });

  it('a dying or hidden (fogged) building shows none', () => {
    const { world, images, flags } = setup();
    const a = building(world, 'tc1');
    const b = building(world, 'tc1');
    flags.update(world as never);
    expect(shown(images)).toBe(2);
    world.addComponent(a, 'dying', { ttlMs: 100 } as never);
    (b.sprite as unknown as { visible: boolean }).visible = false;
    flags.update(world as never);
    expect(shown(images)).toBe(0);
  });

  it('re-attaches with the new anchors when the texture changes (age-up)', () => {
    const { world, images, flags } = setup();
    const e = building(world, 'tc1');
    flags.update(world as never);
    (e.sprite as unknown as { texture: { key: string } }).texture = { key: 'tc2' };
    flags.update(world as never);
    expect(shown(images)).toBe(2);
    expect(flags.stats().shown).toBe(2);
  });

  it('re-attaches to a replaced sprite', () => {
    const { world, images, flags } = setup();
    const e = building(world, 'tc1', {}, { x: 10, y: 10 });
    flags.update(world as never);
    const old = e.sprite as unknown as { visible: boolean };
    (e as unknown as { sprite: unknown }).sprite = { ...old, x: 50 };
    old.visible = false;
    flags.update(world as never);
    expect(shown(images)).toBe(1);
    expect(images.find((i) => i.visible)?.x).toBe(50);
  });

  it('frees the cloths when the building leaves the world', () => {
    const { world, images, flags } = setup();
    const e = building(world, 'tc2');
    flags.update(world as never);
    world.remove(e);
    expect(shown(images)).toBe(0);
    building(world, 'tc2');
    flags.update(world as never);
    expect(images).toHaveLength(2);
  });

  it('with maxInView 1, only the building nearest the camera centre waves', async () => {
    const { world, flags, images } = setup();
    const far = building(world, 'tc1', {}, { x: 300, y: 100 });
    const near = building(world, 'tc1', {}, { x: 20, y: 10 });
    const { FlagOverlay } = await import('../../../iso/flagOverlay');
    const pose = vi.spyOn(FlagOverlay.prototype, 'pose');
    flags.update(world as never);
    expect(flags.stats()).toEqual({ shown: 2, waving: 1 });
    expect(pose.mock.calls.filter((c) => c[2]).map((c) => c[0])).toEqual([near]);
    expect(pose.mock.calls.filter((c) => !c[2]).map((c) => c[0])).toEqual([far]);
    pose.mockRestore();
    // The waving one is the near one: hold every cloth and only it stops waving.
    flags.setDevWaving(false);
    flags.update(world as never);
    expect(flags.stats()).toEqual({ shown: 2, waving: 0 });
    expect(images).toHaveLength(2);
  });

  it('reuses its waver list frame to frame and forgets buildings that left the view', async () => {
    const { world, flags } = setup();
    const near = building(world, 'tc1', {}, { x: 20, y: 10 });
    const far = building(world, 'tc1', {}, { x: 300, y: 100 });
    flags.update(world as never);
    const list = (flags as unknown as { wavers: unknown[] }).wavers;
    expect(list).toHaveLength(2);
    (near.sprite as unknown as { x: number }).x = 5000;
    const { FlagOverlay } = await import('../../../iso/flagOverlay');
    const pose = vi.spyOn(FlagOverlay.prototype, 'pose');
    flags.update(world as never);
    expect((flags as unknown as { wavers: unknown[] }).wavers).toBe(list);
    expect(list).toHaveLength(1);
    expect(pose.mock.calls.filter((c) => c[2]).map((c) => c[0])).toEqual([far]);
    pose.mockRestore();
    expect(flags.stats()).toEqual({ shown: 2, waving: 1 });
  });

  it('a building outside the view holds its cloth still', () => {
    const { world, flags } = setup();
    building(world, 'tc1', {}, { x: 5000, y: 0 });
    flags.update(world as never);
    expect(flags.stats()).toEqual({ shown: 1, waving: 0 });
  });
});

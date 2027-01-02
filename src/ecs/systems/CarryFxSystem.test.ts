import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { createEcsWorld } from '../world';
import type { Entity } from '../components';
import { ANIM_FRAMES, frameIndex, unitSheetLayout } from '../../iso/art/units/layout';

vi.mock('phaser', () => ({ default: { Textures: { Events: { REMOVE: 'removetexture' } } } }));
vi.mock('../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go }));
vi.mock('../../iso/art/loadArt', () => ({ generateLoadArt: () => undefined, loadArtBytes: () => 0 }));

const { CarryFxSystem } = await import('./CarryFxSystem');

/** A recording image: every setter chains, `destroy` marks it. */
interface FakeImage {
  key: string;
  destroyed: boolean;
}

function fakeImage(key: string): FakeImage {
  const img = { key, destroyed: false };
  const p: unknown = new Proxy(img, {
    get: (t, k) => {
      if (k === 'key' || k === 'destroyed') return t[k];
      if (k === 'destroy') return () => void (t.destroyed = true);
      if (k === 'frame') return { name: '0' };
      return () => p;
    },
  });
  return p as FakeImage;
}

/** A scene with a texture manager emitter and an image factory that records what it makes. */
function fakeScene() {
  const listeners = new Map<string, Set<(key: string) => void>>();
  const images: FakeImage[] = [];
  const scene = {
    add: {
      image: (_x: number, _y: number, key: string) => {
        const img = fakeImage(key);
        images.push(img);
        return img;
      },
    },
    cameras: { main: { width: 1280, height: 720, zoom: 1, scrollX: 0, scrollY: 0 } },
    textures: {
      exists: () => false,
      on: (ev: string, fn: (key: string) => void) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(fn);
      },
      off: (ev: string, fn: (key: string) => void) => void listeners.get(ev)?.delete(fn),
    },
  };
  const emit = (ev: string, key: string): void => {
    for (const fn of [...(listeners.get(ev) ?? [])]) fn(key);
  };
  const count = (ev: string): number => listeners.get(ev)?.size ?? 0;
  return { scene: scene as unknown as Phaser.Scene, images, emit, count };
}

const SHEET = 'unit~swordsman~chungarian';

function body(key: string, frame: number) {
  return { x: 640, y: 360, depth: 10, alpha: 0.6, visible: true, flipX: false, originY: 0.8, frame: { name: String(frame) }, texture: { key } };
}

/** A dying swordsman whose drawn body shows the last frame of the fall. */
function dyingSwordsman(): Entity {
  const last = frameIndex(unitSheetLayout('swordsman'), 2, 'death', ANIM_FRAMES.death - 1);
  return {
    unit: { unitType: 'swordsman' },
    position: { tx: 10, ty: 13 },
    dying: { startedAt: 0 },
    owner: { playerId: 2 },
    sprite: body(SHEET, last),
  } as unknown as Entity;
}

/** A villager walking with a full wood load. */
function loadedVillager(): Entity {
  const walk = frameIndex(unitSheetLayout('villager'), 0, 'walk', 0);
  return {
    unit: { unitType: 'villager' },
    position: { tx: 10, ty: 10 },
    gatherer: { resourceType: 'wood', carryingType: 'wood', carrying: 10, capacity: 10 },
    owner: { playerId: 1 },
    sprite: { ...body('unit~villager~chungarian', walk), alpha: 1 },
  } as unknown as Entity;
}

const seeAll = { isVisible: () => true };

describe('CarryFxSystem wiring', () => {
  it('leaves one corpse per fallen unit, however many frames its last fall frame shows', () => {
    const f = fakeScene();
    const world = createEcsWorld();
    world.add(dyingSwordsman());
    const sys = new CarryFxSystem(f.scene, world, seeAll);
    for (let i = 0; i < 5; i++) sys.update(16);
    expect(sys.stats().remains).toBe(1);
    expect(f.images.filter((i) => i.key === SHEET)).toHaveLength(1);
    sys.destroy();
  });

  it("a texture REMOVE event destroys the corpses of that sheet (body and team mask)", () => {
    const f = fakeScene();
    const world = createEcsWorld();
    world.add(dyingSwordsman());
    const sys = new CarryFxSystem(f.scene, world, seeAll);
    sys.update(16);
    expect(sys.stats().remains).toBe(1);
    f.emit('removetexture', 'unit~other');
    expect(sys.stats().remains).toBe(1);
    f.emit('removetexture', SHEET);
    expect(sys.stats().remains).toBe(0);
    const corpse = f.images.filter((i) => i.key !== 'carry_loads' && i.key.startsWith(SHEET));
    expect(corpse).toHaveLength(2);
    expect(corpse.every((i) => i.destroyed)).toBe(true);
    sys.destroy();
  });

  it('destroy removes the REMOVE listener', () => {
    const f = fakeScene();
    const sys = new CarryFxSystem(f.scene, createEcsWorld(), seeAll);
    sys.update(16);
    expect(f.count('removetexture')).toBe(1);
    sys.destroy();
    expect(f.count('removetexture')).toBe(0);
  });

  it('the dev switch off clears the loads and the corpses; on brings the loads back', () => {
    const f = fakeScene();
    const world = createEcsWorld();
    world.add(dyingSwordsman());
    world.add(loadedVillager());
    const sys = new CarryFxSystem(f.scene, world, seeAll);
    sys.update(16);
    expect(sys.stats()).toMatchObject({ loads: 1, remains: 1, on: true });
    sys.setDevEnabled(false);
    sys.update(16);
    expect(sys.stats()).toMatchObject({ loads: 0, remains: 0, on: false });
    sys.setDevEnabled(true);
    sys.update(16);
    // The fallen unit already left its corpse once; it does not leave another.
    expect(sys.stats()).toMatchObject({ loads: 1, remains: 0, on: true });
    sys.destroy();
  });
});

import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { MapData } from '../../map/MapData';
import { FogOfWarData } from '../../map/FogOfWarData';
import { TERRAIN } from '../../map/TerrainTypes';
import { tileToScreen } from '../../iso/coordinates';
import { createEcsWorld } from '../world';

// The system's Phaser side is faked: sprites are plain records, the deer art is ready at once.
vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go, LightManager: { of: () => null } }));
vi.mock('../../iso/art/wildlifeArt', () => ({ WILDLIFE_KEYS: {}, generateWildlifeArt: () => undefined }));
vi.mock('../../iso/art/units/DeerArt', () => ({
  DEER_KEY: 'wildlife_deer',
  deerArt: () => ({ key: 'wildlife_deer', originY: new Float32Array(140).fill(0.8), painted: new Uint8Array(140) }),
  deerFramesLeft: () => 0,
  pumpDeerArt: () => undefined,
  readyDeerFrame: (k: number) => k,
  releaseDeerArt: () => undefined,
}));
vi.mock('./wildlife/BirdLayer', () => ({ BirdLayer: class { active = 0; update() {} clear() {} destroy() {} } }));
vi.mock('./wildlife/FishJumpLayer', () => ({ FishJumpLayer: class { active = 0; update() {} clear() {} destroy() {} } }));

const { WildlifeSystem } = await import('./WildlifeSystem');

interface FakeSprite {
  visible: boolean;
  frame: { name: string };
  [k: string]: unknown;
}

function fakeScene(cam: { scrollX: number; scrollY: number }) {
  const sprites: FakeSprite[] = [];
  const sprite = (): FakeSprite => {
    const s: FakeSprite = { visible: true, frame: { name: '0' } };
    const chain = () => s;
    for (const m of ['setScale', 'setTint', 'setOrigin', 'setFlipX', 'setPosition', 'setDepth']) s[m] = chain;
    s.setFrame = (f: number) => ((s.frame = { name: String(f) }), s);
    s.setVisible = (v: boolean) => ((s.visible = v), s);
    s.destroy = () => undefined;
    return s;
  };
  const scene = {
    add: { sprite: () => (sprites.push(sprite()), sprites[sprites.length - 1]) },
    cameras: { main: { width: 1280, height: 720, zoom: 1, ...cam } },
    textures: { exists: () => true, get: () => ({ source: [] }) },
  };
  return { scene: scene as unknown as Phaser.Scene, sprites };
}

/** A grass map with a forest strip, so herds find homes far from the keep-away point. */
function meadow(): MapData {
  const map = new MapData(64, 64, TERRAIN.grass);
  for (let y = 0; y < 64; y++) for (let x = 40; x < 43; x++) map.setTile(x, y, TERRAIN.forest);
  return map;
}

function allVisible(): FogOfWarData {
  const fog = new FogOfWarData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) fog.markVisible(x, y);
  return fog;
}

/** Points the camera at the first herd's home. */
function camOn(sys: InstanceType<typeof WildlifeSystem>, cam: { scrollX: number; scrollY: number }): void {
  const h = sys.debugState().herds[0]!;
  const s = tileToScreen(h.home);
  cam.scrollX = s.sx - 640;
  cam.scrollY = s.sy - 360;
}

describe('WildlifeSystem (M38)', () => {
  it('places nothing while the toggle is off', () => {
    const { scene, sprites } = fakeScene({ scrollX: 0, scrollY: 0 });
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [{ tx: 5, ty: 5 }], () => false);
    sys.update(16, 16);
    expect(sys.debugState().herds.length).toBe(0);
    expect(sprites.length).toBe(0);
  });

  it('shows deer on seen tiles in view and hides them on explored-only tiles', () => {
    const fog = allVisible();
    const cam = { scrollX: 0, scrollY: 0 };
    const { scene, sprites } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), fog, 5, [{ tx: 5, ty: 5 }], () => true);
    sys.update(16, 16);
    expect(sys.debugState().herds.length).toBeGreaterThan(0);
    camOn(sys, cam);
    sys.update(16, 16);
    expect(sys.debugState().shownDeer).toBeGreaterThan(0);
    fog.dimVisibleToExplored();
    sys.update(16, 16);
    expect(sys.debugState().shownDeer).toBe(0);
    expect(sprites.every((s) => !s.visible)).toBe(true);
  });

  it('hides everything when turned off and resumes the same herds when turned back on', () => {
    let on = true;
    const cam = { scrollX: 0, scrollY: 0 };
    const { scene, sprites } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [{ tx: 5, ty: 5 }], () => on);
    sys.update(16, 16);
    camOn(sys, cam);
    sys.update(16, 16);
    expect(sprites.some((s) => s.visible)).toBe(true);
    on = false;
    sys.update(16, 16);
    expect(sprites.every((s) => !s.visible)).toBe(true);
    const at = sys.debugState().herds.map((h) => h.deer.map((d) => [d.tx, d.ty, d.progress]));
    for (let i = 0; i < 200; i++) sys.update(100, 100);
    expect(sys.debugState().herds.map((h) => h.deer.map((d) => [d.tx, d.ty, d.progress]))).toEqual(at);
    expect(sprites.every((s) => !s.visible)).toBe(true);
    const count = sprites.length;
    on = true;
    sys.update(16, 16);
    expect(sys.debugState().shownDeer).toBeGreaterThan(0);
    // The pooled sprites come back; no new ones.
    expect(sprites.length).toBe(count);
  });

  it('runs a herd from a unit that walks up to it', () => {
    const world = createEcsWorld();
    const cam = { scrollX: 0, scrollY: 0 };
    const { scene } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, world, meadow(), allVisible(), 5, [{ tx: 5, ty: 5 }], () => true);
    sys.update(16, 16);
    const h = sys.debugState().herds[0]!;
    const d = h.deer[0]!;
    world.add({ position: { tx: d.tx + 2, ty: d.ty }, unit: { unitType: 'scout' } } as never);
    for (let i = 0; i < 20; i++) sys.update(16, 16);
    expect(h.deer.some((x) => x.state === 'flee')).toBe(true);
  });

  it('greys the coats in winter and thins the birds', () => {
    const { scene } = fakeScene({ scrollX: 0, scrollY: 0 });
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [], () => true);
    sys.setWinter(1);
    sys.setClimate({ current: 'clear', previous: 'clear', fade: 1 } as never, { current: 'winter' } as never);
    expect(sys.debugState().winter).toBe(1);
    expect(sys.debugState().factor).toBeLessThan(1);
  });
});

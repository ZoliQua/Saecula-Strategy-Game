import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { MapData } from '../../map/MapData';
import { FogOfWarData } from '../../map/FogOfWarData';
import { TERRAIN } from '../../map/TerrainTypes';
import { tileToScreen } from '../../iso/coordinates';
import { createEcsWorld } from '../world';
import { WILDLIFE } from '../../config/visualWildlife';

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
  releaseDeerArt: () => release(),
}));
// The bird layer records each frame's input, so tests can see the startles and the gull sea tile.
const birdInputs: { startles: unknown[]; seaInView: unknown }[] = [];
vi.mock('./wildlife/BirdLayer', () => ({
  BirdLayer: class {
    active = 0;
    update(_ms: number, input: { startles: unknown[]; seaInView: unknown }) {
      birdInputs.push(input);
    }
    clear() {}
    destroy() {}
  },
}));
const release = vi.fn();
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
    for (const m of ['setScale', 'setOrigin', 'setFlipX', 'setDepth']) s[m] = chain;
    s.setTint = (t: number) => ((s.tint = t), s);
    s.setPosition = (x: number, y: number) => ((s.x = x), (s.y = y), s);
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
  expect(sys.debugState().herds.length).toBeGreaterThan(0);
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

  it('reports only walking or running deer, and none while off (M39 prints)', () => {
    let on = false;
    const { scene } = fakeScene({ scrollX: 0, scrollY: 0 });
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [{ tx: 5, ty: 5 }], () => on);
    const seen: object[] = [];
    sys.forEachMovingDeer((k) => seen.push(k));
    expect(seen).toEqual([]);
    on = true;
    sys.update(16, 16);
    const d = sys.debugState().herds[0]!.deer[0]!;
    for (const h of sys.debugState().herds) for (const x of h.deer) x.state = 'graze';
    d.state = 'wander';
    const calls: [object, boolean][] = [];
    sys.forEachMovingDeer((k, _tx, _ty, running) => calls.push([k, running]));
    expect(calls).toEqual([[d, false]]);
    d.state = 'flee';
    calls.length = 0;
    sys.forEachMovingDeer((k, _tx, _ty, running) => calls.push([k, running]));
    expect(calls).toEqual([[d, true]]);
    on = false;
    sys.update(16, 16);
    calls.length = 0;
    sys.forEachMovingDeer((k, _tx, _ty, running) => calls.push([k, running]));
    expect(calls).toEqual([]);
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
    expect(sys.debugState().herds.length).toBeGreaterThan(0);
    const h = sys.debugState().herds[0]!;
    const d = h.deer[0]!;
    world.add({ position: { tx: d.tx + 2, ty: d.ty }, unit: { unitType: 'scout' } } as never);
    for (let i = 0; i < 20; i++) sys.update(16, 16);
    expect(h.deer.some((x) => x.state === 'flee')).toBe(true);
  });

  it('greys the coats of shown deer in winter and thins the birds', () => {
    const cam = { scrollX: 0, scrollY: 0 };
    const { scene, sprites } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [], () => true);
    sys.update(16, 16);
    camOn(sys, cam);
    sys.update(16, 16);
    expect(sprites.length).toBeGreaterThan(0);
    expect(sprites.every((s) => s.tint === 0xffffff)).toBe(true);
    sys.setWinter(1);
    expect(sprites.every((s) => s.tint === WILDLIFE.winterTint)).toBe(true);
    sys.setClimate({ current: 'clear', previous: 'clear', fade: 1 } as never, { current: 'winter' } as never);
    expect(sys.debugState().factor).toBeLessThan(1);
  });

  it('hides a deer for the one frame it is moved off a just-built tile', () => {
    const cam = { scrollX: 0, scrollY: 0 };
    const { scene, sprites } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [], () => true);
    sys.update(16, 16);
    camOn(sys, cam);
    sys.update(16, 16);
    expect(sprites.some((s) => s.visible)).toBe(true);
    // Relocate every deer by 2 tiles at once, as stepHerd does off a just-built tile.
    for (const h of sys.debugState().herds)
      for (const d of h.deer) {
        d.tx += 2;
        d.fromTx = d.tx;
      }
    sys.update(0, 0);
    expect(sprites.every((s) => !s.visible)).toBe(true);
    sys.update(0, 0);
    expect(sprites.some((s) => s.visible)).toBe(true);
  });

  it('skips the water scan while a dry view stays put, rescans when the camera moves', () => {
    const map = meadow();
    map.setTile(60, 60, TERRAIN.water);
    let reads = 0;
    const counting = { width: 64, height: 64, isPassable: (x: number, y: number) => map.isPassable(x, y), getTile: (x: number, y: number) => (reads++, map.getTile(x, y)) };
    const cam = { scrollX: 0, scrollY: 0 };
    const { scene } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, createEcsWorld(), counting, allVisible(), 5, [], () => true);
    for (let i = 0; i < 3; i++) sys.update(16, 16); // placement + the first scans
    const settle = (): number => {
      const before = reads;
      for (let i = 0; i < 6; i++) sys.update(WILDLIFE.scanMs, 16);
      return reads - before;
    };
    settle();
    expect(settle()).toBe(0);
    cam.scrollX += 400;
    expect(settle()).toBeGreaterThan(0);
  });

  it('keeps the water scan result while the camera stays put over seen sea, re-checking only now and then', () => {
    const map = meadow();
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) map.setTile(x, y, TERRAIN.water);
    map.setTile(12, 12, TERRAIN.fish);
    let reads = 0;
    const counting = { width: 64, height: 64, isPassable: (x: number, y: number) => map.isPassable(x, y), getTile: (x: number, y: number) => (reads++, map.getTile(x, y)) };
    const s0 = tileToScreen({ tx: 12, ty: 12 });
    const cam = { scrollX: s0.sx - 640, scrollY: s0.sy - 360 };
    const { scene } = fakeScene(cam);
    const sys = new WildlifeSystem(scene, createEcsWorld(), counting, allVisible(), 5, [], () => true);
    for (let i = 0; i < 4; i++) sys.update(WILDLIFE.scanMs, 16); // placement + the first full scan
    birdInputs.length = 0;
    // 32 scan cycles (two frames each: threat scan, then the water part).
    let busy = 0;
    for (let i = 0; i < 64; i++) {
      const before = reads;
      sys.update(i % 2 === 0 ? WILDLIFE.scanMs : 0, 16);
      if (reads > before) busy++;
    }
    expect(busy).toBeLessThanOrEqual(5); // one re-check per 8 scans
    expect(busy).toBeGreaterThan(0);
    // The cached gull sea tile is handed on every frame in between.
    expect(birdInputs.every((b) => b.seaInView !== null)).toBe(true);
  });

  /** Distinct, non-empty startle lists the birds were handed (one per threat scan that found any). */
  const startleScans = (): number => new Set(birdInputs.filter((b) => b.startles.length > 0).map((b) => b.startles)).size;

  it('a woodcutter standing at the forest edge for 5 minutes startles crows at most once', () => {
    const world = createEcsWorld();
    world.add({ unit: { type: 'villager', civ: 'hungarian' }, position: { tx: 39, ty: 20 } } as never);
    const { scene } = fakeScene({ scrollX: tileToScreen({ tx: 39, ty: 20 }).sx - 640, scrollY: tileToScreen({ tx: 39, ty: 20 }).sy - 360 });
    const sys = new WildlifeSystem(scene, world, meadow(), allVisible(), 5, [], () => true);
    birdInputs.length = 0;
    for (let t = 0; t < 5 * 60 * 1000; t += 125) sys.update(125, 16);
    expect(startleScans()).toBeLessThanOrEqual(1);
  });

  it('a unit walking onto the forest edge startles crows once on arrival', () => {
    const world = createEcsWorld();
    const pos = { tx: 30, ty: 20 };
    world.add({ unit: { type: 'swordsman', civ: 'hungarian' }, position: pos } as never);
    const s = tileToScreen({ tx: 35, ty: 20 });
    const { scene } = fakeScene({ scrollX: s.sx - 640, scrollY: s.sy - 360 });
    const sys = new WildlifeSystem(scene, world, meadow(), allVisible(), 5, [], () => true);
    for (let t = 0; t < 5000; t += 125) sys.update(125, 16);
    birdInputs.length = 0;
    for (let x = 30; x <= 39; x++) {
      pos.tx = x;
      for (let t = 0; t < 1000; t += 125) sys.update(125, 16);
    }
    for (let t = 0; t < 60000; t += 125) sys.update(125, 16);
    expect(startleScans()).toBe(1);
  });

  it('releases the deer sheet on destroy even if the match ends mid-bake', () => {
    release.mockClear();
    const { scene } = fakeScene({ scrollX: 0, scrollY: 0 });
    const sys = new WildlifeSystem(scene, createEcsWorld(), meadow(), allVisible(), 5, [], () => true);
    sys.destroy();
    expect(release).toHaveBeenCalledTimes(1);
  });
});

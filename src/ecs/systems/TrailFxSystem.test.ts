import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { createEcsWorld } from '../world';
import type { Entity } from '../components';
import { tileToScreen } from '../../iso/coordinates';

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 } } }));
vi.mock('../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go, LightManager: { of: () => null } }));
vi.mock('../../iso/art/trailArt', () => ({
  TRAIL_KEYS: { prints: 'trail_prints', foam: 'trail_foam', spray: 'trail_spray', bits: 'trail_bits' },
  PRINT_FRAME: { foot: 0, hoof: 1, wheel: 2, deer: 3 },
  BIT_FRAME: { wood: 0, stone: 1, leaf: 2, chaff: 3, drop: 4 },
  generateTrailArt: () => undefined,
}));

const { TrailFxSystem } = await import('./TrailFxSystem');

/** Any chained Phaser call returns the same fake. */
function chain(): unknown {
  const target = { emitted: 0 };
  const p: unknown = new Proxy(target, {
    get: (t, k) => (k === 'emitted' ? t.emitted : k === 'emitParticleAt' ? () => (t.emitted++, p) : () => p),
  });
  return p;
}

function scene(cam: { scrollX: number; scrollY: number }): Phaser.Scene {
  return {
    add: { image: () => chain(), particles: () => chain() },
    cameras: { main: { width: 1280, height: 720, zoom: 1, ...cam } },
    time: { now: 0 },
    textures: { exists: () => false },
  } as unknown as Phaser.Scene;
}

const sea = { getTile: () => 4 as never, width: 32, height: 32 };
const noDeer = { forEachMovingDeer: () => undefined };

/** A galley sailing east along ty = 10 from tx = 10, advanced by hand. */
function sailing(): Entity {
  return {
    position: { tx: 10, ty: 10 },
    unit: { unitType: 'galley' },
    movable: { speed: 1.5, path: [{ tx: 11, ty: 10 }], progress: 0, facing: 'SE' },
    owner: { playerId: 2 },
  } as unknown as Entity;
}

function run(seen: boolean): { wakes: number; prints: number } {
  const world = createEcsWorld();
  const ship = world.add(sailing());
  const at = tileToScreen({ tx: 10, ty: 10 });
  const cam = { scrollX: at.sx - 640, scrollY: at.sy - 360 };
  const sys = new TrailFxSystem(scene(cam), world, sea, { isVisible: () => seen }, noDeer);
  for (let i = 0; i < 20; i++) {
    ship.movable!.progress = (i % 10) / 10;
    sys.update(50);
  }
  const st = sys.stats();
  sys.destroy();
  return { wakes: st.wakes, prints: st.prints };
}

describe('TrailFxSystem', () => {
  it('creates nothing while switched off', () => {
    const boom = () => {
      throw new Error('scene touched');
    };
    const s = {
      add: new Proxy({}, { get: () => boom }),
      cameras: { main: { width: 1280, height: 720, zoom: 1, scrollX: 0, scrollY: 0 } },
      time: { now: 0 },
      textures: { exists: () => false },
    } as unknown as Phaser.Scene;
    const map = { getTile: () => 0 as never, width: 8, height: 8 };
    const sys = new TrailFxSystem(s, createEcsWorld(), map, { isVisible: () => true }, { forEachMovingDeer: boom });
    sys.setDevEnabled(false);
    expect(() => sys.update(16)).not.toThrow();
    expect(sys.stats()).toMatchObject({ prints: 0, wakes: 0, on: false });
    sys.destroy();
  });

  it('a ship on a seen tile leaves a wake; the same ship on an unseen tile leaves nothing', () => {
    expect(run(true).wakes).toBeGreaterThan(0);
    expect(run(false)).toEqual({ wakes: 0, prints: 0 });
  });
});

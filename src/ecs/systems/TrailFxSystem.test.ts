import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { createEcsWorld } from '../world';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../iso/art/lighting/LightManager', () => ({ lit: <T>(go: T) => go, LightManager: { of: () => null } }));
vi.mock('../../iso/art/trailArt', () => ({ TRAIL_KEYS: {}, PRINT_FRAME: {}, BIT_FRAME: {}, generateTrailArt: () => { throw new Error('art made while off'); } }));

const { TrailFxSystem } = await import('./TrailFxSystem');

describe('TrailFxSystem', () => {
  it('creates nothing while switched off', () => {
    const boom = () => {
      throw new Error('scene touched');
    };
    const scene = {
      add: new Proxy({}, { get: () => boom }),
      cameras: { main: { width: 1280, height: 720, zoom: 1, scrollX: 0, scrollY: 0 } },
      time: { now: 0 },
      textures: { exists: () => false },
    } as unknown as Phaser.Scene;
    const map = { getTile: () => 0 as never, width: 8, height: 8 };
    const sys = new TrailFxSystem(scene, createEcsWorld(), map, { isVisible: () => true }, { forEachMovingDeer: boom });
    sys.setDevEnabled(false);
    expect(() => sys.update(16)).not.toThrow();
    expect(sys.stats()).toMatchObject({ prints: 0, wakes: 0, on: false });
    sys.destroy();
  });
});

import { World } from 'miniplex';
import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { FORGE_SPARKS } from '../../../config/visual';
import { FORGE_LIGHT } from '../../../iso/art/lighting/buildingLights';
import type { Entity } from '../../components';

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, Math: { Between: (a: number) => a } } }));
vi.mock('../../../iso/textures', () => ({ FX_KEYS: { spark: 'spark' } }));
vi.mock('../../../iso/liveView', () => ({ liveView: () => ({ x: -10_000, y: -10_000, right: 10_000, bottom: 10_000 }) }));
vi.mock('../../../iso/buildingTextures', () => ({
  BUILDING_LIGHT: new Map([['blacksmith~a', { lights: [{ dx: 4, dy: -20, color: FORGE_LIGHT.color }] }]]),
}));

const { ForgeSparks } = await import('./ForgeSparks');

function setup(patch: Record<string, unknown> = {}) {
  const emitted: Array<[number, number, number]> = [];
  const emitter = {
    setDepth: () => emitter,
    emitParticleAt: (x: number, y: number, n: number) => void emitted.push([x, y, n]),
    killAll: () => undefined,
    getAliveParticleCount: () => emitted.length,
    destroy: () => undefined,
  };
  const scene = { add: { particles: () => emitter }, cameras: { main: {} } } as unknown as Phaser.Scene;
  const world = new World<Entity>();
  const sprite = { texture: { key: 'blacksmith~a' }, visible: true, displayHeight: 80 };
  world.add({ building: { type: 'blacksmith', footprint: { width: 2, height: 2 } }, position: { tx: 10, ty: 10 }, sprite, ...patch } as unknown as Entity);
  return { sparks: new ForgeSparks(scene, world as never), emitted, sprite };
}

/** Runs the sparks over two full periods. */
function run(sparks: InstanceType<typeof ForgeSparks>): void {
  for (let t = 0; t <= 2 * FORGE_SPARKS.everyMs; t += 50) sparks.update(t);
}

describe('ForgeSparks', () => {
  it('throws bursts at the forge anchor of a finished, visible forge', () => {
    const { sparks, emitted } = setup();
    run(sparks);
    expect(emitted.length).toBeGreaterThanOrEqual(2);
    expect(emitted[0]![2]).toBe(FORGE_SPARKS.burst[0]);
  });

  it('throws none over an invisible (fogged) forge', () => {
    const { sparks, emitted, sprite } = setup();
    sprite.visible = false;
    run(sparks);
    expect(emitted).toEqual([]);
  });

  it('throws none while the forge is under construction or dying', () => {
    for (const patch of [{ underConstruction: { elapsed: 1, totalTime: 10 } }, { dying: { ttlMs: 100 } }]) {
      const { sparks, emitted } = setup(patch);
      run(sparks);
      expect(emitted).toEqual([]);
    }
  });

  it('throws none while switched off', () => {
    const { sparks, emitted } = setup();
    sparks.setDevEnabled(false);
    run(sparks);
    expect(emitted).toEqual([]);
  });
});

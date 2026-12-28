import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WIND } from '../../config/visual';
import type { SeasonState } from '../../game/seasons';
import type { WeatherState } from '../../game/weather';

const published: { strength: number }[] = [];
let resets = 0;
vi.mock('../../iso/art/lighting/IsoLightPipeline', () => ({
  setSceneWind: (_s: unknown, w: { strength: number }) => published.push({ strength: w.strength }),
  clearSceneWind: () => {
    resets++;
  },
}));
vi.mock('../../iso/art/leafArt', () => ({ LEAF_KEY: 'wind_leaves', generateLeafArt: () => undefined }));

/** A leaf layer that keeps every leaf alive (the worst case for the cap). */
const emitted: { x: number; y: number; depthY: number }[] = [];
let cleared = 0;
vi.mock('./wind/LeafLayer', () => ({
  LeafLayer: class {
    setWind(): void {}
    update(): void {}
    emit(x: number, y: number, depthY: number): void {
      emitted.push({ x, y, depthY });
    }
    alive(): number {
      return emitted.length;
    }
    clear(): void {
      cleared++;
      emitted.length = 0;
    }
    destroy(): void {}
  },
}));

const { WindFxSystem } = await import('./WindFxSystem');
const { settingsStore } = await import('../../ui/settings');

const AUTUMN: SeasonState = { current: 'autumn', next: 'winter', blend: 0 } as SeasonState;
const SUMMER: SeasonState = { current: 'summer', next: 'autumn', blend: 0 } as SeasonState;
const w = (k: WeatherState['current']): WeatherState => ({ current: k, previous: k, fade: 1 });

const scene = {
  time: { now: 0 },
  cameras: { main: { width: 1280, height: 720, zoom: 1, scrollX: 0, scrollY: 0 } },
  textures: { exists: () => false },
};

/** 200 leaf trees in view: odd tx are in sight, even tx are not. */
const trees = {
  forEachLeafTree: (_v: unknown, _m: number, fn: (x: number, cy: number, cw: number, tx: number, ty: number, by: number) => void) => {
    for (let i = 0; i < 200; i++) fn(i * 100, 100, 20, i, 0, 140);
  },
};
const fog = { isVisible: (tx: number) => tx % 2 === 1 };

function run(sys: InstanceType<typeof WindFxSystem>, frames: number): void {
  for (let i = 0; i < frames; i++) {
    scene.time.now += 16;
    sys.update(16);
  }
}

beforeEach(() => {
  published.length = 0;
  emitted.length = 0;
  cleared = 0;
  resets = 0;
  settingsStore.setState({ weatherFx: true });
});

describe('WindFxSystem', () => {
  it('publishes the weather strength: a storm bends harder than clear weather', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    run(sys, 1);
    expect(published.at(-1)?.strength).toBeCloseTo(WIND.strength.clear, 9);
    sys.setClimate(w('storm'), SUMMER);
    run(sys, 1);
    expect(published.at(-1)?.strength).toBeCloseTo(WIND.strength.storm, 9);
    sys.destroy();
  });

  it('drops no leaves in summer, but the sway stays on', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    sys.setClimate(w('storm'), SUMMER);
    run(sys, 300);
    expect(emitted).toHaveLength(0);
    expect(published.at(-1)?.strength).toBeGreaterThan(0);
    sys.destroy();
  });

  it('autumn storm: only from seen trees, at the crown, on the base row, within the caps', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    sys.setClimate(w('storm'), AUTUMN);
    let before = 0;
    for (let i = 0; i < 2000; i++) {
      run(sys, 1);
      expect(emitted.length - before).toBeLessThanOrEqual(WIND.leaves.maxPerFrame);
      before = emitted.length;
    }
    expect(emitted.length).toBe(WIND.leaves.max);
    for (const e of emitted) {
      const tx = Math.round(e.x / 100);
      expect(Math.abs(e.x - tx * 100)).toBeLessThanOrEqual(10);
      expect(fog.isVisible(tx)).toBe(true);
      expect(e.depthY).toBe(140);
      expect(Math.abs(e.y - 100)).toBeLessThanOrEqual(20 * 0.3);
    }
    expect(sys.stats().leaves).toBe(WIND.leaves.max);
    sys.destroy();
  });

  it('snowfall drops none', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    sys.setClimate(w('snow'), AUTUMN);
    run(sys, 300);
    expect(emitted).toHaveLength(0);
    sys.destroy();
  });

  it('the weather-effects toggle off clears the leaves and stops new ones; the bend stays', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    sys.setClimate(w('rain'), AUTUMN);
    run(sys, 200);
    expect(emitted.length).toBeGreaterThan(0);
    settingsStore.setState({ weatherFx: false });
    expect(cleared).toBe(1);
    run(sys, 200);
    expect(emitted).toHaveLength(0);
    expect(published.at(-1)?.strength).toBeCloseTo(WIND.strength.rain, 9);
    sys.destroy();
  });

  it('dev off publishes no bend and clears the leaves', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    sys.setClimate(w('storm'), AUTUMN);
    run(sys, 100);
    sys.setDevEnabled(false);
    run(sys, 5);
    expect(published.at(-1)?.strength).toBe(0);
    expect(emitted).toHaveLength(0);
    expect(sys.stats().on).toBe(false);
    sys.destroy();
  });
});

describe('WindFxSystem (fix round 1)', () => {
  it('reuses the seen leaf-tree list for treeCacheMs, then collects it again', () => {
    let walks = 0;
    const counting = {
      forEachLeafTree: (v: unknown, m: number, fn: Parameters<typeof trees.forEachLeafTree>[2]) => {
        walks++;
        trees.forEachLeafTree(v, m, fn);
      },
    };
    const sys = new WindFxSystem(scene as never, counting, fog, 7);
    sys.setClimate(w('storm'), AUTUMN);
    const t0 = scene.time.now;
    run(sys, 10); // 160 ms of spawning frames
    expect(emitted.length).toBeGreaterThan(1);
    expect(walks).toBe(1);
    while (scene.time.now - t0 < WIND.leaves.treeCacheMs + 100) run(sys, 1);
    expect(walks).toBe(2);
    sys.destroy();
  });

  it('destroy resets the scene wind to the default', () => {
    const sys = new WindFxSystem(scene as never, trees, fog, 7);
    run(sys, 1);
    sys.destroy();
    expect(resets).toBe(1);
  });
});

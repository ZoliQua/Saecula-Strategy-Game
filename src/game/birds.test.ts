import { tileToScreen } from '../iso/coordinates';
import { describe, expect, it } from 'vitest';
import { BIRDS } from '../config/visualWildlife';
import { TERRAIN } from '../map/TerrainTypes';
import { BirdPlanner, birdFactor, flightPoint, startleTiles, visibleAt, type BirdInput } from './birds';
import type { SeasonState } from './seasons';
import type { WeatherState } from './weather';

const view = { x: 0, y: 0, width: 800, height: 600, right: 800, bottom: 600 };
const season = (current: SeasonState['current']): SeasonState => ({ current, next: current, blend: 0, remainingMs: Infinity });
const weather = (current: WeatherState['current'], previous = current, fade = 1): WeatherState => ({ current, previous, fade });
const input = (o: Partial<BirdInput> = {}): BirdInput => ({ view, factor: 1, startles: [], seaInView: null, active: 0, ...o });

function run(p: BirdPlanner, ms: number, o: Partial<BirdInput> = {}) {
  const out = [];
  for (let t = 0; t < ms; t += 500) out.push(...p.update(500, input(o)));
  return out;
}

describe('birdFactor', () => {
  it('follows weather and season', () => {
    expect(birdFactor(weather('storm'), season('summer'))).toBe(0);
    expect(birdFactor(weather('snow'), season('summer'))).toBe(0);
    expect(birdFactor(weather('clear'), season('summer'))).toBe(1);
    expect(birdFactor(weather('clear'), season('winter'))).toBe(BIRDS.winterFactor);
    expect(birdFactor(weather('clear', 'rain', 0.6), season('summer'))).toBe(1);
    expect(birdFactor(weather('clear', 'storm', 0.4), season('summer'))).toBe(0);
  });
});

describe('BirdPlanner', () => {
  it('spawns nothing at factor 0', () => {
    expect(run(new BirdPlanner(5), 600000, { factor: 0 })).toHaveLength(0);
  });
  it('spawns crows about every mean pass interval without sea', () => {
    const f = run(new BirdPlanner(5), 600000);
    const expected = 600000 / ((BIRDS.passEveryMs[0] + BIRDS.passEveryMs[1]) / 2);
    expect(f.length).toBeGreaterThan(expected * 0.5);
    expect(f.length).toBeLessThan(expected * 1.5);
    expect(f.every((x) => x.kind === 'crow' && x.path === 'cross')).toBe(true);
  });
  it('spawns gull circles over sea', () => {
    const f = run(new BirdPlanner(5), 300000, { seaInView: { tx: 10, ty: 10 } });
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((x) => x.kind === 'gull' && x.path === 'circle')).toBe(true);
  });
  it('a startle in the same zone fires once per cooldown', () => {
    const p = new BirdPlanner(5);
    const s = [{ tx: 20, ty: 20 }];
    const n = (dt: number): number => p.update(dt, input({ startles: s })).filter((f) => f.rises).length;
    expect(n(100)).toBe(1);
    expect(n(10000)).toBe(0);
    expect(n(21000)).toBe(1);
  });
  it('startles never fire at factor 0 and thin out deterministically in winter', () => {
    const s = [{ tx: 20, ty: 20 }];
    const p0 = new BirdPlanner(5);
    for (let i = 0; i < 40; i++) expect(p0.update(40000, input({ startles: s, factor: 0 }))).toHaveLength(0);
    const count = (factor: number): number => {
      const p = new BirdPlanner(5);
      let c = 0;
      for (let i = 0; i < 200; i++) c += p.update(31000, input({ startles: s, factor })).filter((f) => f.rises).length;
      return c;
    };
    expect(count(1)).toBe(200);
    expect(count(0.4)).toBe(count(0.4));
    expect(count(0.4)).toBeGreaterThan(40);
    expect(count(0.4)).toBeLessThan(120);
  });
  it('per-frame winter re-rolls cannot beat the zone cooldown', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const p = new BirdPlanner(seed);
      let flocks = 0;
      for (let t = 0; t < 60000; t += 16) flocks += p.update(16, input({ startles: [{ tx: 20, ty: 20 }], factor: 0.4 })).filter((f) => f.rises).length;
      expect(flocks).toBeLessThanOrEqual(2);
    }
  });
  it('only startle flights rise from the ground', () => {
    const p = new BirdPlanner(5);
    const [st] = p.update(10, input({ startles: [{ tx: 5, ty: 12 }] })).filter((f) => f.rises);
    expect(flightPoint(st!, 0).groundY - flightPoint(st!, 0).y).toBe(0);
    const [cross] = run(new BirdPlanner(5), 120000);
    cross!.ageMs = 0;
    expect(flightPoint(cross!, 0).groundY - flightPoint(cross!, 0).y).toBe(cross!.altitude);
    expect(cross!.rises).toBe(false);
  });
  it('respects maxFlocks', () => {
    const p = new BirdPlanner(5);
    expect(run(p, 300000, { active: BIRDS.maxFlocks, startles: [{ tx: 3, ty: 3 }] })).toHaveLength(0);
  });
  it('flock size stays in range', () => {
    for (const f of run(new BirdPlanner(9), 1200000)) {
      expect(f.birds.length).toBeGreaterThanOrEqual(BIRDS.flock[0]);
      expect(f.birds.length).toBeLessThanOrEqual(BIRDS.flock[1]);
    }
  });
});

describe('flightPoint', () => {
  it('keeps gulls inside their circle and shadow below the bird', () => {
    const [f] = run(new BirdPlanner(5), 300000, { seaInView: { tx: 10, ty: 10 } });
    for (let age = 0; age < f!.lifeMs; age += 700) {
      f!.ageMs = age;
      f!.birds.forEach((_, i) => {
        const p = flightPoint(f!, i);
        expect(Math.hypot(p.groundX - f!.cx, (p.groundY - f!.cy) / 0.5)).toBeLessThanOrEqual(f!.r + 1e-6);
        expect(p.groundY - p.y).toBeLessThanOrEqual(f!.altitude + 1e-6);
        expect([0, 1, 2, 3]).toContain(p.frame);
      });
    }
  });
  it('draws circling gulls round the sea tile itself (the ground point is shifted by the altitude)', () => {
    const [f] = run(new BirdPlanner(5), 300000, { seaInView: { tx: 10, ty: 10 } });
    const sea = tileToScreen({ tx: 10, ty: 10 });
    let sy = 0;
    let n = 0;
    for (let age = 0; age < f!.lifeMs; age += 350) {
      f!.ageMs = age;
      f!.birds.forEach((_, i) => {
        sy += flightPoint(f!, i).y;
        n++;
      });
    }
    expect(Math.abs(sy / n - sea.sy)).toBeLessThan(f!.r * 0.5 * 0.3);
    expect(f!.cy - sea.sy).toBeCloseTo(f!.altitude, 6);
  });
  it('a crossing ends outside the view', () => {
    const [f] = run(new BirdPlanner(5), 120000);
    f!.ageMs = f!.lifeMs;
    for (let i = 0; i < f!.birds.length; i++) {
      const p = flightPoint(f!, i);
      const out = p.x < view.x || p.x > view.right || p.groundY < view.y || p.groundY > view.bottom;
      expect(out).toBe(true);
    }
  });
  it('startle flocks leave the view', () => {
    const p = new BirdPlanner(3);
    const [f] = p.update(10, input({ startles: [{ tx: 5, ty: 12 }] })).filter((f) => f.rises);
    f!.ageMs = f!.lifeMs;
    const pt = flightPoint(f!, 0);
    expect(pt.x < view.x || pt.x > view.right || pt.groundY < view.y || pt.groundY > view.bottom).toBe(true);
  });
});

describe('visibleAt', () => {
  const fog = { isVisible: (x: number, y: number) => x === 3 || x === 9 ? y === 4 : false, width: 8, height: 8 };
  it('is true only for the visible tile, flooring input', () => {
    expect(visibleAt(fog, 3.7, 4.2)).toBe(true);
    expect(visibleAt(fog, 4, 4)).toBe(false);
    expect(visibleAt(fog, -1, 4)).toBe(false);
    expect(visibleAt(fog, 9, 4)).toBe(false);
    expect(visibleAt(fog, 3, 8)).toBe(false);
  });
});

describe('startleTiles', () => {
  const map = {
    width: 5,
    height: 5,
    getTile: (x: number, y: number) => (x === 2 && y === 2 ? TERRAIN.forest : TERRAIN.grass),
    isPassable: (x: number, y: number) => !(x === 2 && y === 2),
  };
  it('keeps passable unit tiles next to forest', () => {
    const r = startleTiles([{ tx: 1, ty: 1 }, { tx: 4, ty: 4 }, { tx: 2, ty: 2 }], map);
    expect(r).toEqual([{ tx: 1, ty: 1 }]);
    expect(startleTiles([{ tx: 1.6, ty: 1.4 }, { tx: 4.9, ty: 4.9 }], map)).toEqual([{ tx: 1, ty: 1 }]);
  });
});

import { describe, expect, it } from 'vitest';
import { WIND } from '../../../config/visual';
import { LeafSpawner, leafVelocity, pickIndex } from './leafPlan';

describe('LeafSpawner', () => {
  const run = (sp: LeafSpawner, rate: number, ms: number, step: number, alive = 0): number => {
    let n = 0;
    for (let t = 0; t < ms; t += step) n += sp.step(step, rate, alive);
    return n;
  };

  it('spawns rate × time: 10/s over 1 000 ms in 16 ms steps gives 10 ± 1', () => {
    const n = run(new LeafSpawner(60, 3), 10, 1000, 16);
    expect(n).toBeGreaterThanOrEqual(9);
    expect(n).toBeLessThanOrEqual(11);
  });

  it('spawns nothing while the pool is full', () => {
    expect(run(new LeafSpawner(60, 3), 50, 2000, 16, 60)).toBe(0);
  });

  it('caps the free room: never more than max − alive', () => {
    const sp = new LeafSpawner(60, 3);
    expect(sp.step(1000, 100, 59)).toBe(1);
  });

  it('a long frame (a 5 s pause) never bursts past one frame cap', () => {
    const sp = new LeafSpawner(60, 3);
    expect(sp.step(5000, 10, 0)).toBeLessThanOrEqual(3);
    // The carry is capped too: the next frames are not a delayed burst.
    expect(sp.step(16, 10, 0)).toBeLessThanOrEqual(3);
    expect(sp.step(16, 10, 0)).toBe(0);
  });

  it('a storm over a large forest keeps within maxPerFrame every frame', () => {
    const sp = new LeafSpawner(WIND.leaves.max, WIND.leaves.maxPerFrame);
    for (let i = 0; i < 500; i++) expect(sp.step(16, 1e6, 0)).toBeLessThanOrEqual(WIND.leaves.maxPerFrame);
  });

  it('rate 0 clears the carry', () => {
    const sp = new LeafSpawner(60, 3);
    sp.step(90, 10, 0); // 0.9 carried
    sp.step(16, 0, 0);
    expect(sp.step(16, 10, 0)).toBe(0); // 0.16, not 1.06
  });

  it('ignores bad input', () => {
    const sp = new LeafSpawner(60, 3);
    expect(sp.step(Number.NaN, 10, 0)).toBe(0);
    expect(sp.step(16, Number.NaN, 0)).toBe(0);
    expect(sp.step(-16, 10, 0)).toBe(0);
  });
});

describe('pickIndex', () => {
  it('covers all of [0, 7) over 100 counters and is stable', () => {
    const seen = new Set<number>();
    for (let k = 0; k < 100; k++) {
      const i = pickIndex(7, k);
      expect(Number.isInteger(i)).toBe(true);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(7);
      expect(pickIndex(7, k)).toBe(i);
      seen.add(i);
    }
    expect(seen.size).toBe(7);
  });

  it('n ≤ 1 gives 0', () => {
    expect(pickIndex(1, 123)).toBe(0);
    expect(pickIndex(0, 5)).toBe(0);
  });
});

describe('leafVelocity', () => {
  const dir = { x: Math.cos(0.3), y: Math.sin(0.3) };

  it('points along the wind in x and down in y', () => {
    const v = leafVelocity(dir, 0.5);
    expect(v.vx).toBeGreaterThan(0);
    expect(v.vy).toBeGreaterThan(0);
    const left = leafVelocity({ x: -1, y: 0 }, 0.5);
    expect(left.vx).toBeLessThan(0);
  });

  it('grows with strength, with a floor at minWind', () => {
    expect(leafVelocity(dir, 1).vx).toBeGreaterThan(leafVelocity(dir, 0.5).vx);
    expect(leafVelocity(dir, 0).vx).toBeCloseTo(leafVelocity(dir, WIND.leaves.minWind).vx, 9);
    expect(leafVelocity(dir, 0.5).vx).toBeCloseTo(WIND.leaves.driftPxPerSec * 0.5 * dir.x, 9);
  });

  it('falls fallPx over the life on average', () => {
    const L = WIND.leaves;
    const calm = leafVelocity({ x: 1, y: 0 }, 0.5);
    const meanFall = (L.fallPx[0] + L.fallPx[1]) / 2;
    const meanLife = (L.lifeMs[0] + L.lifeMs[1]) / 2;
    expect(calm.vy).toBeCloseTo((meanFall / meanLife) * 1000, 9);
  });

  it('always falls, across the whole wind cone, even in a storm', () => {
    const L = WIND.leaves;
    const fall = ((L.fallPx[0] + L.fallPx[1]) / (L.lifeMs[0] + L.lifeMs[1])) * 1000;
    for (const strength of [WIND.strength.storm, WIND.strength.rain]) {
      for (let deg = -WIND.dirConeDeg; deg <= WIND.dirConeDeg; deg += 1) {
        const a = (deg * Math.PI) / 180;
        const v = leafVelocity({ x: Math.cos(a), y: Math.sin(a) }, strength);
        expect(v.vy).toBeGreaterThan(0);
        expect(v.vy).toBeGreaterThanOrEqual(L.minFallFraction * fall - 1e-9);
      }
    }
  });
});

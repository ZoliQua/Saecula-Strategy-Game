import { describe, expect, it } from 'vitest';
import { WILDLIFE } from '../config/visualWildlife';
import { MapData } from '../map/MapData';
import { TERRAIN } from '../map/TerrainTypes';
import { deerPose, createHerd, stepHerd, type Herd } from './herd';
import type { HerdPlan } from './wildlife';

const home = { tx: 30, ty: 30 };
const plan: HerdPlan = {
  index: 0,
  home,
  members: [
    { stag: true, tx: 30, ty: 30 },
    { stag: false, tx: 31, ty: 30 },
    { stag: false, tx: 30, ty: 31 },
    { stag: false, tx: 29, ty: 30 },
  ],
};

function open(): MapData {
  return new MapData(64, 64, TERRAIN.grass);
}

function run(herd: Herd, map: MapData, threats: { tx: number; ty: number }[], ms: number, step = 100): void {
  for (let t = 0; t < ms; t += step) stepHerd(herd, map, threats, step, []);
}

const dist = (a: { tx: number; ty: number }, b: { tx: number; ty: number }) => Math.hypot(a.tx - b.tx, a.ty - b.ty);

describe('stepHerd (M38)', () => {
  it('flees from a close threat and gains distance', () => {
    const map = open();
    const herd = createHerd(plan, 1);
    const threat = { tx: 33, ty: 30 };
    stepHerd(herd, map, [threat], 100, []);
    expect(herd.deer.every((d) => d.state === 'flee')).toBe(true);
    const before = herd.deer.map((d) => dist(d, threat));
    run(herd, map, [threat], 2000);
    herd.deer.forEach((d, i) => expect(dist(d, threat)).toBeGreaterThan(before[i]!));
  });

  it('calms down after the threat leaves', () => {
    const map = open();
    const herd = createHerd(plan, 1);
    stepHerd(herd, map, [{ tx: 33, ty: 30 }], 100, []);
    run(herd, map, [{ tx: 60, ty: 60 }], WILDLIFE.fleeMinMs + WILDLIFE.calmMs + 2000);
    expect(herd.deer.some((d) => d.state === 'flee')).toBe(false);
  });

  it('stays near home over five minutes', () => {
    const map = open();
    const herd = createHerd(plan, 2);
    for (let t = 0; t < 300_000; t += 100) {
      stepHerd(herd, map, [], 100, []);
      for (const d of herd.deer) expect(dist(d, home)).toBeLessThanOrEqual(WILDLIFE.homeRadius + 1);
    }
  });

  it('never stands on a blocked tile', () => {
    const map = open();
    for (let x = 26; x <= 34; x++) {
      for (let y = 26; y <= 34; y++) {
        if (Math.max(Math.abs(x - 30), Math.abs(y - 30)) === 3) map.setTile(x, y, TERRAIN.water);
      }
    }
    const herd = createHerd(plan, 3);
    for (let t = 0; t < 120_000; t += 100) {
      stepHerd(herd, map, t < 5000 ? [{ tx: 33, ty: 30 }] : [], 100, []);
      for (const d of herd.deer) {
        expect(map.isPassable(d.tx, d.ty)).toBe(true);
        expect(map.isPassable(d.fromTx, d.fromTy)).toBe(true);
      }
    }
  });

  it('moves a deer off a tile that became blocked', () => {
    const map = open();
    const herd = createHerd(plan, 1);
    map.setTile(31, 30, TERRAIN.water);
    stepHerd(herd, map, [], 100, []);
    expect(map.isPassable(herd.deer[1]!.tx, herd.deer[1]!.ty)).toBe(true);
  });

  it('relocates a blocked home', () => {
    const map = open();
    for (let y = 20; y < 40; y++) map.setTile(34, y, TERRAIN.forest);
    const herd = createHerd(plan, 1);
    map.setTile(30, 30, TERRAIN.water);
    stepHerd(herd, map, [], 100, []);
    expect(map.isPassable(herd.home.tx, herd.home.ty)).toBe(true);
  });

  it('ignores dt = 0', () => {
    const herd = createHerd(plan, 1);
    const snap = JSON.stringify(herd.deer);
    stepHerd(herd, open(), [{ tx: 31, ty: 31 }], 0, []);
    expect(JSON.stringify(herd.deer)).toBe(snap);
  });

  it('is time-slice independent for fleeing', () => {
    const threat = { tx: 33, ty: 30 };
    const a = createHerd(plan, 1);
    const b = createHerd(plan, 1);
    stepHerd(a, open(), [threat], 500, []);
    stepHerd(a, open(), [threat], 500, []);
    stepHerd(b, open(), [threat], 1000, []);
    a.deer.forEach((d, i) => {
      const p = deerPose(d);
      const q = deerPose(b.deer[i]!);
      expect(Math.abs(p.tx - q.tx)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(p.ty - q.ty)).toBeLessThanOrEqual(0.05);
    });
  });

  it('cycles walk frames 0..5', () => {
    const herd = createHerd(plan, 1);
    const d = herd.deer[0]!;
    d.state = 'wander';
    const frames = new Set<number>();
    for (let i = 0; i < 40; i++) {
      d.walked = i * 0.08;
      frames.add(deerPose(d).frame);
    }
    expect([...frames].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('a threat between fleeTiles and calmTiles does not start a flee but holds an existing one', () => {
    const map = open();
    const mid = { tx: 30 + 7, ty: 30 };
    const calm = createHerd(plan, 1);
    run(calm, map, [mid], 1000);
    expect(calm.deer.some((d) => d.state === 'flee')).toBe(false);

    const herd = createHerd(plan, 1);
    stepHerd(herd, map, [{ tx: 33, ty: 30 }], 100, []);
    // Keep a threat in the band for far longer than fleeMinMs: still fleeing.
    const threat = { tx: herd.deer[0]!.tx + 7, ty: herd.deer[0]!.ty };
    stepHerd(herd, map, [threat], WILDLIFE.fleeMinMs + 1000, []);
    expect(herd.deer.every((d) => d.state === 'flee')).toBe(true);
  });

  it('does not rescan every step for an unrelocatable home', () => {
    const map = new MapData(64, 64, TERRAIN.grass); // no forest: no home can qualify
    const herd = createHerd(plan, 1);
    map.setTile(30, 30, TERRAIN.water);
    stepHerd(herd, map, [], 100, []);
    expect(herd.homeRetryMs).toBeGreaterThan(0);
    const before = herd.homeRetryMs;
    stepHerd(herd, map, [], 100, []);
    expect(herd.homeRetryMs).toBe(before - 100);
  });
});

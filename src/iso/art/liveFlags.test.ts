import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CIV_IDS } from '../../config/civs';
import { FLAGS } from '../../config/visual';
import type { AgeId, CivId } from '../../types';
import type { LitArt } from './lighting/normalLayer';
import { lightingData, PIN_TEAM, PINNED_BUILDING_TYPES } from './testing/pinnedArt.testkit';
import { hashPainting, installRecordingCanvas, type RecordedCanvas } from './testing/recordingCanvas.testkit';

/*
 * M41 live flag cloth: with live mode on, IsoPainter.flag paints only the
 * pole and records the cloth's hanging point; off (the default), every
 * painting is exactly the old one (the civ pin tests guard every hash).
 */

let painter: typeof import('./isoPainter');
let props: typeof import('./isoProps');
let buildings: typeof import('./buildings');
let flagArt: typeof import('./flagArt');

beforeAll(async () => {
  installRecordingCanvas();
  painter = await import('./isoPainter');
  props = await import('./isoProps');
  buildings = await import('./buildings');
  flagArt = await import('./flagArt');
});

afterEach(() => painter.setLiveFlagCloth(false));

function logOf(paint: (p: InstanceType<typeof painter.IsoPainter>) => void): { log: string[]; art: LitArt } {
  const p = new painter.IsoPainter(2, 2, 80, 1);
  paint(p);
  const art = p.result(false);
  return { log: [...(p.canvas as unknown as RecordedCanvas).log], art };
}

const AGES: readonly AgeId[] = [1, 2, 3];
/** Anchors per civ and age, filled by the town-centre cases below. */
const counted = new Map<string, number>();

describe('IsoPainter live flag cloth', () => {
  it('is off by default', () => {
    expect(painter.liveFlagCloth()).toBe(false);
  });

  it('live mode paints the baked log without its cloth tail and records one anchor', () => {
    const baked = logOf((p) => p.flag(1, 1, 30, 22, PIN_TEAM, true));
    painter.setLiveFlagCloth(true);
    const live = logOf((p) => p.flag(1, 1, 30, 22, PIN_TEAM, true));
    const pole = logOf((p) => props.paintFlagPole(p.ctx, 10, 10, 22));
    expect(live.log).toEqual(baked.log.slice(0, pole.log.length));
    expect(baked.log.length).toBeGreaterThan(live.log.length);
    expect(baked.art.flags).toEqual([]);
    expect(live.art.flags).toHaveLength(1);
    expect(live.art.flags?.[0]?.big).toBe(true);
  });

  it('records the pole top (x + 1, y − pole + 1) in world px from the front corner', () => {
    painter.setLiveFlagCloth(true);
    const p = new painter.IsoPainter(2, 2, 80, 1);
    p.flag(1, 1, 30, 22, PIN_TEAM, false);
    const [x, y] = p.p(1, 1, 30);
    const a = p.result(false).flags?.[0];
    expect(a).toEqual({ dx: (x + 1 - p.cx) / 2, dy: (y - 22 + 1 - p.by) / 2, big: false });
  });

  it('still: true keeps the full cloth baked and records nothing', () => {
    const baked = logOf((p) => p.flag(1, 1, 30, 22, PIN_TEAM, true));
    painter.setLiveFlagCloth(true);
    const still = logOf((p) => p.flag(1, 1, 30, 22, PIN_TEAM, true, true));
    expect(still.log).toEqual(baked.log);
    expect(still.art.flags).toEqual([]);
  });

  it('switching live mode on and off leaves the Hungarian town centre pins untouched', () => {
    const pins: Record<AgeId, string> = { 1: '2bd4ba82ec0d2cd8', 2: '2cee8103dcdb5fc2', 3: '2a709387bddf1346' };
    painter.setLiveFlagCloth(true);
    buildings.paintBuilding('town_center', PIN_TEAM, 2, 'hungarian', false);
    painter.setLiveFlagCloth(false);
    for (const age of AGES) {
      const hash = hashPainting(() => lightingData(buildings.paintBuilding('town_center', PIN_TEAM, age, 'hungarian', false)));
      expect(hash).toBe(pins[age]);
    }
  });
});

/** One painting of the pin list (`<type>@<age>` or `wonder~s<stage>`). */
type PinCase = readonly [string, () => LitArt];

function pinCases(civ: CivId): PinCase[] {
  const cases: PinCase[] = [];
  for (const age of AGES)
    for (const type of PINNED_BUILDING_TYPES) cases.push([`${type}@${age}`, () => buildings.paintBuilding(type, PIN_TEAM, age, civ, false)]);
  for (const stage of [1, 2, 3] as const) cases.push([`wonder~s${stage}`, () => buildings.paintWonderStage(stage, civ)]);
  return cases;
}

/** Paints in live mode, spying on flag(): the pole tops of the live (non-still) flags and whether every flag() ran untransformed. */
function paintSpied(paint: () => LitArt): { art: LitArt; tops: Array<readonly [number, number]>; identity: boolean } {
  painter.setLiveFlagCloth(true);
  const tops: Array<readonly [number, number]> = [];
  let identity = true;
  const orig = painter.IsoPainter.prototype.flag;
  const spy = vi.spyOn(painter.IsoPainter.prototype, 'flag').mockImplementation(function (this: InstanceType<typeof painter.IsoPainter>, u, v, z, pole, team, big, still) {
    const t = this.ctx.getTransform();
    const o = t.transformPoint(new DOMPoint(0, 0));
    const one = t.transformPoint(new DOMPoint(1, 1));
    if (o.x !== 0 || o.y !== 0 || one.x !== 1 || one.y !== 1) identity = false;
    if (!still) {
      const [x, y] = this.p(u, v, z);
      tops.push([x, y - pole]);
    }
    orig.call(this, u, v, z, pole, team, big, still);
  });
  try {
    return { art: paint(), tops, identity };
  } finally {
    spy.mockRestore();
  }
}

describe.each(CIV_IDS)('%s buildings in live mode', (civ) => {
  it('every pinned painting: one anchor per flag() call, each at a painted pole top, its cloth inside the frame', () => {
    const problems: string[] = [];
    for (const [name, paint] of pinCases(civ)) {
      const { art, tops, identity } = paintSpied(paint);
      if (!identity) problems.push(`${name}: flag() under a transform`);
      const flags = art.flags ?? [];
      if (flags.length !== tops.length) problems.push(`${name}: ${flags.length} anchors for ${tops.length} flags`);
      if (name.startsWith('town_center@')) counted.set(`${civ}@${name.slice(-1)}`, flags.length);
      const log = (art.canvas as unknown as RecordedCanvas).log;
      const { width, height } = art.canvas;
      flags.forEach((a, i) => {
        const [px, py] = flagArt.flagTexturePoint(width, height, a);
        // A symmetric trim keeps the centre and the bottom: the point moves with the crop.
        const [tx, ty] = flagArt.flagTexturePoint(width - 14, height - 31, a);
        if (Math.abs(tx - (px - 7)) > 1e-9 || Math.abs(ty - (py - 31)) > 1e-9) problems.push(`${name}: trim moves the point`);
        const top = tops[i] ?? [NaN, NaN];
        // The hanging point sits one px right of and below the pole top (on the 2 px pole stroke).
        if (Math.hypot(px - 1 - top[0], py - 1 - top[1]) > 1e-9) problems.push(`${name}: anchor ${i} off its pole top`);
        if (!log.includes(`lineTo(${top[0]},${top[1]})`)) problems.push(`${name}: pole ${i} not painted`);
        const w = a.big ? FLAGS.big.w : FLAGS.small.w;
        // The stamped cloth spans x px − 1 .. px − 1 + w and rises about 1.5 px above the hanging point.
        if (px - 1 < 0 || px - 1 + w > width || py - 2 < 0) problems.push(`${name}: cloth ${i} leaves the frame`);
      });
    }
    expect(problems).toEqual([]);
  });
});

describe('town centre flags overall', () => {
  it('most town centres carry live flags', () => {
    if (process.env['PRINT_FLAG_COUNTS']) console.log([...counted].map(([k, n]) => `${k}: ${n}`).join('\n'));
    expect(counted.size).toBe(CIV_IDS.length * AGES.length);
    const withFlags = [...counted.values()].filter((n) => n > 0).length;
    expect(withFlags).toBeGreaterThanOrEqual(counted.size / 2);
  });
});

import type { DeerAnim } from '../../../game/herd';
import { axesAlong, type Axes, type Figure } from './figure';
import { gallopLeg, STAND, type LegState } from './horse';
import { M } from './materials';
import { applyDir, applyPoint, compose, IDENTITY, madd, norm, rotationAbout, scale, translation, type V3, type Xform } from './rigMath';

/*
 * M38 deer, derived from the horse rig (horse.ts): the same two-segment
 * leg model driven by gallopLeg, on a slimmer barrel (about 0.75 of the
 * horse's radii), with a long upright neck, a small tapered head, big
 * ears, a white rump patch and a short tail. Only the stag wears
 * antlers. No tack, no team colour. Modelled in rig px (x forward, y
 * left, z up); the sheet paints it at WILDLIFE.scale of a unit.
 */

const TAU = Math.PI * 2;
const UPPER = 8.8;
const LOWER = 9.6;
/** The hind leg's hock: the upper segment leans back, the cannon comes forward again (the joint points backwards). */
const HOCK = 0.3;

interface DeerPose {
  body: Xform;
  legs: [LegState, LegState, LegState, LegState];
  /** Neck angle above the horizontal (rad); negative = head down to the grass. */
  neck: number;
  /** Head direction below the horizontal (rad, + = nose down). */
  head: number;
  /** Tail flick (−1..1). */
  tail: number;
}

const PIVOT: V3 = [0, 0, 22];

const scaleLeg = (s: LegState, k: number, f: number): LegState => ({ swing: s.swing * k, fold: s.fold * f });

function deerPose(anim: DeerAnim, i: number): DeerPose {
  if (anim === 'walk') {
    const p = i / 6;
    // Lateral walk: each hind foot a quarter cycle before the front foot of its side.
    const legs = [0, 0.5, 0.25, 0.75].map((o) => scaleLeg(gallopLeg((p + o) % 1), 0.62, 0.55)) as DeerPose['legs'];
    const bob = 0.55 * Math.sin(2 * TAU * p);
    return { body: translation([0, 0, bob]), legs, neck: 1.02 + 0.06 * Math.sin(2 * TAU * p), head: 0.62, tail: 0.2 * Math.sin(TAU * p) };
  }
  if (anim === 'run') {
    const p = i / 6;
    // The horse's transverse gallop, longer reaching legs and a stronger rocking pitch.
    const legs = [0.5, 0.62, 0.0, 0.1].map((o) => scaleLeg(gallopLeg((p + o) % 1), 1.2, 1)) as DeerPose['legs'];
    const pitch = 0.12 * Math.cos(TAU * p);
    const lift = 1.6 + 1.6 * Math.sin(TAU * p + 0.6);
    return { body: compose(translation([0, 0, lift]), rotationAbout(PIVOT, [0, 1, 0], pitch)), legs, neck: 0.72 - 0.1 * Math.cos(TAU * p), head: 0.38, tail: 1 };
  }
  // Graze: 0 = head up, alert; 1 = head down to the grass (neck pitched to about −60°), shoulders dipped a little.
  if (i >= 1) {
    const dipFront: LegState = { swing: 0.12, fold: 0.18 };
    return { body: rotationAbout([-9, 0, 20], [0, 1, 0], 0.07), legs: [dipFront, dipFront, STAND, STAND], neck: -1.05, head: 1.45, tail: -0.3 };
  }
  return { body: IDENTITY, legs: [STAND, STAND, STAND, STAND], neck: 1.3, head: 0.8, tail: 0.15 };
}

/** Point on the barrel's surface: x along it, z above its centre, on side s (±1), pushed out by `lift`. */
function onBarrel(c: V3, r: V3, x: number, z: number, s: number, lift: number): V3 {
  const q = 1 - (x / r[0]) ** 2 - (z / r[2]) ** 2;
  const y = r[1] * Math.sqrt(Math.max(0, q));
  return [c[0] + x, c[1] + s * (y + lift), c[2] + z];
}

/**
 * Spots of the summer coat (x along the barrel, z above its centre): a
 * broken row either side of the spine and an irregular scatter over the
 * flank, thinning towards the belly line and the shoulder.
 */
const SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-8.2, 2.4], [-6.3, 3.2], [-4.1, 3.6], [-1.8, 3.8], [0.6, 3.7], [2.9, 3.3], [5.0, 2.7],
  [-9.0, 0.6], [-7.2, 1.3], [-5.0, 1.9], [-2.9, 2.2], [-0.6, 2.1], [1.7, 1.8], [4.0, 1.2],
  [-6.0, -0.4], [-3.7, 0.4], [-1.5, 0.0], [0.9, 0.3], [2.8, -0.5],
];

/** Paints a deer (stag with antlers, or doe) in one pose. */
export function drawDeer(fig: Figure, stag: boolean, anim: DeerAnim, i: number): void {
  const pose = deerPose(anim, i);
  const B = pose.body;
  const at = (p: V3): V3 => applyPoint(B, p);
  const bAxes: Axes = [B.x, B.y, B.z];
  const D = M.deer;

  // Legs: fine and long; the hind legs bend at the hock.
  const tops: V3[] = [[7.6, 2.5, 19.6], [7.6, -2.5, 19.6], [-8.2, 2.6, 20.6], [-8.2, -2.6, 20.6]];
  tops.forEach((top, k) => {
    const s = pose.legs[k] ?? STAND;
    const hind = k >= 2;
    const a = at(top);
    const upAngle = s.swing - (hind ? HOCK : 0);
    const knee = madd(a, [Math.sin(upAngle), 0, -Math.cos(upAngle)], hind ? UPPER * 1.02 : UPPER * 0.98);
    const lowAngle = s.swing - s.fold + (hind ? HOCK : 0);
    const hoof = madd(knee, [Math.sin(lowAngle), 0, -Math.cos(lowAngle)], LOWER * (hind ? 0.98 : 1.0));
    fig.cone(a, knee, hind ? 2.15 : 1.75, hind ? 0.95 : 0.85, D.coat);
    fig.capsule(knee, hoof, 0.72, D.coat);
    fig.cone(madd(hoof, [0, 0, 1], 0.5), madd(hoof, [0, 0, 1], -0.8), 0.78, 0.95, D.hoof);
  });

  // Barrel: slimmer than the horse's, chest deep, belly tucked.
  const barrelC: V3 = [-0.4, 0, 22.4];
  const barrelR: V3 = [10.4, 4.3, 4.8];
  fig.ellipsoid(at(barrelC), bAxes, barrelR, D.coat);
  fig.ellipsoid(at([7.2, 0, 23.0]), bAxes, [4.6, 3.9, 5.2], D.coat);
  fig.ellipsoid(at([-7.6, 0, 23.4]), bAxes, [5.2, 4.3, 5.0], D.coat);
  // Cream belly, seen below the flank line.
  fig.ellipsoid(at([-0.6, 0, 22.0]), bAxes, [9.6, 4.45, 4.9], D.belly, { n: [0, 0, -1], at: at([0, 0, 18.6]) });
  // White rump patch behind the haunches (the coat covers its sides).
  fig.ellipsoid(at([-7.9, 0, 23.6]), bAxes, [5.75, 3.7, 4.4], D.belly, { n: [-1, 0, 0], at: at([-11.2, 0, 0]) });
  for (const s of [1, -1]) {
    for (const [x, z] of SPOTS) fig.sphere(at(onBarrel(barrelC, barrelR, x, z, s, -0.3)), 0.72, D.spots);
  }

  // Short black tail over the white rump, flicking (raised as a flag when running).
  const t0 = at([-12.4, 0, 25.6]);
  const t1 = at([-13.8, pose.tail * 0.8, 23.2 + pose.tail * 0.6]);
  fig.capsule(t0, t1, 0.95, D.nose);

  // Long, upright neck.
  const neckBase = at([8.6, 0, 25.4]);
  const neckLen = pose.neck < 0 ? 15.2 : 13.8;
  const neckDir = norm(applyDir(B, [Math.cos(pose.neck), 0, Math.sin(pose.neck)]));
  const poll = madd(neckBase, neckDir, neckLen);
  fig.cone(neckBase, poll, 3.05, 1.7, D.coat);
  // Pale throat patch under the jaw.
  fig.sphere(madd(madd(poll, neckDir, -2.2), applyDir(B, [1, 0, 0]), 0.9), 1.45, D.belly);
  const headDir = norm(applyDir(B, [Math.cos(pose.head), 0, -Math.sin(pose.head)]));
  const hAxes = axesAlong(headDir, B.y);
  const up = hAxes[2];
  // Small, tapered head: skull, narrowing muzzle, dark nose.
  fig.ellipsoid(madd(poll, headDir, 1.6), hAxes, [2.9, 1.85, 2.05], D.coat);
  fig.cone(madd(poll, headDir, 2.8), madd(poll, headDir, 6.6), 1.65, 0.85, D.coat);
  fig.sphere(madd(poll, headDir, 6.7), 0.82, D.nose);
  for (const s of [1, -1]) {
    const side = applyDir(B, [0, s, 0]);
    fig.sphere(madd(madd(madd(poll, headDir, 2.1), side, 1.55), up, 0.5), 0.55, M.eye);
    // Big ears, out and up from behind the eyes.
    const earDir = norm(madd(madd(scale(headDir, -0.4), side, 0.95), up, 0.7));
    const earBase = madd(madd(poll, side, 1.1), up, 1.2);
    fig.ellipsoid(madd(earBase, earDir, 2.5), axesAlong(earDir, up), [3.0, 1.45, 0.55], D.coat);
    if (stag) drawAntler(fig, poll, headDir, side, up);
  }
}

/**
 * One antler: a main beam rising up and back from the skull, curving
 * outwards and forwards at the top, with a brow tine, a middle tine and
 * a forked crown.
 */
function drawAntler(fig: Figure, poll: V3, headDir: V3, side: V3, up: V3): void {
  const D = M.deer;
  const p = (base: V3, f: number, s: number, u: number): V3 => madd(madd(madd(base, headDir, f), side, s), up, u);
  const base = p(poll, 0.5, 0.75, 1.75);
  const b1 = p(base, -1.5, 2.0, 3.6);
  const b2 = p(b1, -1.0, 1.9, 3.6);
  const b3 = p(b2, 0.8, 0.7, 3.2);
  fig.capsule(base, b1, 0.68, D.antler);
  fig.capsule(b1, b2, 0.56, D.antler);
  fig.capsule(b2, b3, 0.46, D.antler);
  // Brow tine over the face, middle tine, forked crown.
  fig.capsule(p(base, -0.2, 0.4, 0.8), p(base, 3.0, 0.8, 1.6), 0.44, D.antler);
  fig.capsule(b1, p(b1, 2.6, 0.5, 1.5), 0.4, D.antler);
  fig.capsule(b3, p(b3, 1.4, -0.3, 2.1), 0.36, D.antler);
  fig.capsule(b3, p(b3, -1.0, 1.0, 2.0), 0.36, D.antler);
}


import { WIND } from '../../../config/visual';
import type { WindDir } from '../../../game/wind';

/*
 * Falling-leaf decisions (M40), pure: how many leaves to drop this frame,
 * which tree drops one and how it drifts. No Phaser, no Math.random.
 */

const fin = (v: number): number => (Number.isFinite(v) ? v : 0);

/**
 * Turns a leaf rate into whole leaves per frame. The fraction carries to
 * the next frame, but never beyond one frame's cap, so a long frame (a tab
 * switch, a hitch) does not burst; a full pool and a zero rate drop nothing.
 */
export class LeafSpawner {
  private carry = 0;

  constructor(
    private readonly max: number,
    private readonly maxPerFrame: number,
  ) {}

  /** Leaves to spawn now, at `ratePerSec` over `dtMs` with `alive` already falling. */
  step(dtMs: number, ratePerSec: number, alive: number): number {
    const rate = fin(ratePerSec);
    if (rate <= 0) {
      this.carry = 0;
      return 0;
    }
    this.carry = Math.min(this.maxPerFrame, this.carry + (rate * Math.max(0, fin(dtMs))) / 1000);
    const room = Math.max(0, this.max - Math.max(0, fin(alive)));
    const n = Math.min(Math.floor(this.carry), this.maxPerFrame, room);
    this.carry -= n;
    return n;
  }
}

/** A stateless integer hash of the spawn counter `k` into [0, n). */
export function pickIndex(n: number, k: number): number {
  if (!(n > 1)) return 0;
  let h = Math.imul((fin(k) | 0) ^ 0x2c1b3c6d, 0x297a2d39);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) % Math.floor(n);
}

/** A second, independent hash of `k` in [0, 1): where in the crown a leaf starts. */
export function unitHash(k: number, salt: number): number {
  let h = Math.imul((fin(k) | 0) ^ Math.imul(salt | 0, 0x9e3779b1), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * A leaf's mean velocity (world px/s): the drift along the wind,
 * `driftPxPerSec × max(minWind, strength)`, plus the fall (`fallPx` over the
 * life, on the means of both ranges) down the screen. The drift's screen-y part
 * is foreshortened by `driftYFactor`, and the downward speed never drops below
 * `minFallFraction × fall`, so a leaf at the edge of the wind cone in a storm
 * still falls instead of rising or hovering.
 */
export function leafVelocity(dir: WindDir, strength: number): { vx: number; vy: number } {
  const L = WIND.leaves;
  const drift = L.driftPxPerSec * Math.max(L.minWind, fin(strength));
  const fall = ((L.fallPx[0] + L.fallPx[1]) / (L.lifeMs[0] + L.lifeMs[1])) * 1000;
  const vy = Math.max(L.minFallFraction * fall, drift * L.driftYFactor * dir.y + fall);
  return { vx: drift * dir.x, vy };
}

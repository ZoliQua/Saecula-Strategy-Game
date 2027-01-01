import { FLAGS } from '../config/visual';
import { hash2 } from '../iso/art/palette';
import type { WindDir } from './wind';

/** How one flag cloth is shown this frame. */
export interface FlagPose {
  readonly frame: number;
  readonly scaleX: number;
  /** Radians, positive = tip down on screen. */
  readonly rotation: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Cloth frames per second for the wind strength and local gust. */
export function flagRate(strength: number, g: number): number {
  return FLAGS.rate.calm + FLAGS.rate.wind * clamp01(strength) * g;
}

/** Advances the shared wave phase; an accumulator, so it never jumps when the wind changes. */
export function advanceWave(wave: number, dtMs: number, strength: number, g: number): number {
  const n = FLAGS.frames;
  const next = (wave + (dtMs / 1000) * flagRate(strength, g)) % n;
  return next < 0 ? next + n : next;
}

/** Frame, length and tilt of a cloth at phase `wave + offset`. */
export function flagPose(wave: number, offset: number, dir: WindDir, strength: number, g: number): FlagPose {
  const n = FLAGS.frames;
  const p = (((wave + offset) % n) + n) % n;
  const out = Math.min(1, (strength * g) / FLAGS.stretch.full);
  return {
    frame: Math.min(n - 1, Math.floor(p)),
    scaleX: FLAGS.stretch.calm + (1 - FLAGS.stretch.calm) * out,
    rotation: FLAGS.tiltFactor * Math.atan2(dir.y, dir.x) + FLAGS.droopRad * (1 - out),
  };
}

/** Stateless phase offset in [0, frames) so neighbouring flags are out of step. */
export function flagOffset(worldX: number, worldY: number): number {
  return hash2(Math.round(worldX), Math.round(worldY), 41) * FLAGS.frames;
}

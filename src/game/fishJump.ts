import { FISH_JUMP } from '../config/visualWildlife';
import type { TileCoord } from '../iso/coordinates';
import { createRng } from '../map/random';
import { wildlifeSeed } from './wildlife';

/** Picks a visible fish tile now and then; the caller animates the jump with `jumpPose`. */
export class FishJumpPlanner {
  private readonly rng: () => number;
  private remaining: number;

  constructor(seed: number) {
    this.rng = createRng(wildlifeSeed(seed) ^ 0xf15b);
    this.remaining = this.draw();
  }

  private draw(): number {
    const [a, b] = FISH_JUMP.everyMs;
    return a + this.rng() * (b - a);
  }

  /** A candidate tile to jump at, or null (no candidates keeps the timer ready). */
  update(dtMs: number, candidates: readonly TileCoord[]): TileCoord | null {
    this.remaining -= dtMs;
    if (this.remaining > 0 || candidates.length === 0) return null;
    this.remaining = this.draw();
    return candidates[Math.min(candidates.length - 1, Math.floor(this.rng() * candidates.length))] ?? null;
  }
}

export interface JumpPose {
  /** Screen px above the water (0 at both ends, FISH_JUMP.arcPx at the peak). */
  lift: number;
  /** Radians: nose up on the way up, nose down on the way down. */
  tilt: number;
  /** Ripple ring: grows from the splash-down point. */
  ringScale: number;
  ringAlpha: number;
  /** 0..1 progress of the splash droplets (0 before landing). */
  dropT: number;
}

/** Fraction of the jump after which the fish is back in the water (ring and drops start there). */
const LANDING = 0.9;

/** The fish's pose `ageMs` after the jump began; null once the ring has faded. */
export function jumpPose(ageMs: number): JumpPose | null {
  const { durationMs, ringMs, arcPx } = FISH_JUMP;
  const landAt = durationMs * LANDING;
  if (ageMs < 0 || ageMs >= landAt + ringMs) return null;
  const u = Math.min(1, ageMs / durationMs);
  const lift = ageMs >= durationMs ? 0 : 4 * u * (1 - u) * arcPx;
  // The ring lasts its full `ringMs` from the splash-down; the drops finish in the first 60 % of it.
  const since = Math.max(0, ageMs - landAt);
  const rt = since / ringMs;
  return {
    lift,
    tilt: ageMs >= durationMs ? 0 : (0.5 - u) * 1.8,
    ringScale: since > 0 ? 0.3 + rt * 1.2 : 0.3,
    ringAlpha: since > 0 ? 1 - rt : 0,
    dropT: Math.min(1, since / (ringMs * 0.6)),
  };
}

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

/** The fish's pose `ageMs` after the jump began; null once everything has faded. */
export function jumpPose(ageMs: number): JumpPose | null {
  const { durationMs, ringMs, arcPx } = FISH_JUMP;
  if (ageMs < 0 || ageMs >= Math.max(durationMs, ringMs)) return null;
  const u = Math.min(1, ageMs / durationMs);
  const lift = ageMs >= durationMs ? 0 : 4 * u * (1 - u) * arcPx;
  // The ring and drops start when the fish lands (jump start has a small entry ring too).
  const landed = Math.max(0, ageMs - durationMs * 0.9);
  const rt = Math.min(1, landed / (ringMs - durationMs * 0.9));
  return {
    lift,
    tilt: ageMs >= durationMs ? 0 : (0.5 - u) * 1.8,
    ringScale: 0.3 + rt * 1.2,
    ringAlpha: landed > 0 ? 1 - rt : 0,
    dropT: landed > 0 ? rt : 0,
  };
}

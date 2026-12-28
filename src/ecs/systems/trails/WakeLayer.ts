import type Phaser from 'phaser';
import { TRACKS } from '../../../config/visualTracks';
import { pressureFade } from '../../../game/tracks';
import { ART_SCALE } from '../../../iso/art/canvas';
import { lit } from '../../../iso/art/lighting/LightManager';
import { TRAIL_KEYS } from '../../../iso/art/trailArt';
import type { TileCoord } from '../../../iso/coordinates';
import { RowEmitters } from '../combatFx/RowEmitters';
import { TimedImages } from '../combatFx/TimedImages';
import { GROUND_FX_DEPTH } from '../combatFx/fxDepths';
import type { FogLike } from '../wildlife/wildlifeView';

/** Consecutive marks overlap; each one carries this share of the wake's alpha so the streak does not saturate. */
const MARK_ALPHA = 0.6;

/** One foam arm of a wake mark: its sideways drift (px per ms) and the image rotation. */
export interface WakeArm {
  readonly driftX: number;
  readonly driftY: number;
  readonly rotation: number;
}

/**
 * The arm on `side` of a ship heading `dir` (unit screen vector) at
 * `shipPxPerSec` on screen. A mark stays where it was dropped while the ship
 * sails on, and drifts out at `shipPxPerSec × tan(halfAngle)`: the trail of
 * marks then opens at the same on-screen half-angle at any speed. The image
 * turns along that arm line (back and out), so its faded tail points away
 * from the ship.
 */
export function wakeArm(dir: { x: number; y: number }, side: 1 | -1, shipPxPerSec: number): WakeArm {
  // The on-screen perpendicular (not the iso-flattened one): the V then opens
  // at the same angle on screen in every heading.
  const px = -dir.y * side;
  const py = dir.x * side;
  const tan = Math.tan((TRACKS.wake.halfAngleDeg * Math.PI) / 180);
  const out = (Math.max(0, shipPxPerSec) * tan) / 1000;
  return { driftX: px * out, driftY: py * out, rotation: Math.atan2(-dir.y + py * tan, -dir.x + px * tan) };
}

/**
 * Ship wakes (M39): every mark spawns two foam arms at the stern that drift
 * outward and fade (a V behind the hull), and the bow throws spray. The foam
 * streak is painted bright at its left end and faded at its right: the image
 * is anchored at its bright end (origin 0, 0.5) on the stern and turned so its
 * +x runs back along the arm, so the faded tail points away from the ship's
 * travel. Under pool pressure the oldest foam fades out early
 * (`pressureFade`), so recycling never pops a bright arm. Ages run on game time; a mark whose tile goes out of sight hides
 * on the next fog re-check.
 */
export class WakeLayer {
  private readonly foam: TimedImages;
  private readonly sprays: RowEmitters;
  /** Foam images spawned so far; each keeps its spawn number for the pressure fade. */
  private spawned = 0;
  /** Set by the system on a fog re-check frame; the ticks read it. */
  recheck = false;

  constructor(
    scene: Phaser.Scene,
    private readonly fog: FogLike,
  ) {
    this.foam = new TimedImages(
      () => lit(scene.add.image(0, 0, TRAIL_KEYS.foam)).setOrigin(0, 0.5).setDepth(GROUND_FX_DEPTH),
      TRACKS.wake.max,
    );
    this.sprays = new RowEmitters(() =>
      scene.add.particles(0, 0, TRAIL_KEYS.spray, {
        emitting: false,
        lifespan: { min: 380, max: 620 },
        speedX: { min: -16, max: 16 },
        speedY: { min: -30, max: -12 },
        gravityY: 70,
        scale: { start: 0.55, end: 0.2 },
        alpha: { start: 0.85, end: 0 },
      }),
    );
  }

  /**
   * One wake mark: two foam arms starting at the stern point (x, y), `dir`
   * the ship's screen heading, `shipPxPerSec` its screen speed, `scale` its
   * wake size, `alpha` its brightness by speed, `tint` the water colour,
   * `tile` the fog tile (checked at once and on every re-check).
   */
  mark(
    now: number,
    x: number,
    y: number,
    dir: { x: number; y: number },
    shipPxPerSec: number,
    scale: number,
    alpha: number,
    tint: number,
    tile: TileCoord,
  ): void {
    const s = scale / ART_SCALE;
    const widen = TRACKS.wake.widen;
    for (const side of [1, -1] as const) {
      const arm = wakeArm(dir, side, shipPxPerSec);
      const seq = this.spawned++;
      const img = this.foam.spawn(now, (im, age) => {
        const t = age / TRACKS.wake.lifeMs;
        if (t >= 1) return false;
        const fade = (1 - t) * (1 - t) * pressureFade(this.spawned - seq, TRACKS.wake.max);
        im.setPosition(x + arm.driftX * age, y + arm.driftY * age)
          .setScale(s * (1 + widen * 0.35 * t), s * (1.15 + widen * t))
          .setAlpha(MARK_ALPHA * alpha * fade);
        if (age === 0 || this.recheck) im.setVisible(this.fog.isVisible(tile.tx, tile.ty));
        return true;
      });
      img.setRotation(arm.rotation).setTint(tint);
    }
  }

  /** One bow spray puff at (x, y). */
  spray(x: number, y: number): void {
    this.sprays.emitParticleAt(x, y, 1);
  }

  update(now: number): void {
    this.foam.update(now);
  }

  get count(): number {
    return this.foam.count;
  }

  destroy(): void {
    this.foam.destroy();
    this.sprays.destroy();
  }
}

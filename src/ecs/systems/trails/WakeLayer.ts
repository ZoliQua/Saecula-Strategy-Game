import type Phaser from 'phaser';
import { TRACKS } from '../../../config/visualTracks';
import { sideOffset } from '../../../game/tracks';
import { ART_SCALE } from '../../../iso/art/canvas';
import { lit } from '../../../iso/art/lighting/LightManager';
import { TRAIL_KEYS } from '../../../iso/art/trailArt';
import type { TileCoord } from '../../../iso/coordinates';
import { RowEmitters } from '../combatFx/RowEmitters';
import { TimedImages } from '../combatFx/TimedImages';
import { GROUND_FX_DEPTH } from '../combatFx/fxDepths';
import type { FogLike } from '../wildlife/wildlifeView';

/** How far each foam arm turns out from straight back (share of the flattened side vector). */
const ARM_SPREAD = 0.8;
/** A foam arm widens this much (scale Y factor) over its life as it spreads. */
const ARM_WIDEN = 0.7;
/** Consecutive marks overlap; each one carries this share of the wake's alpha so the streak does not saturate. */
const MARK_ALPHA = 0.6;

/**
 * Ship wakes (M39): every mark spawns two foam arms at the stern that drift
 * outward and fade (a V behind the hull), and the bow throws spray. The foam
 * streak is painted bright at its left end and faded at its right: the image
 * is anchored at its bright end (origin 0, 0.5) on the stern and turned so its
 * +x runs back along the arm, so the faded tail points away from the ship's
 * travel. Ages run on game time; a mark whose tile goes out of sight hides
 * on the next fog re-check.
 */
export class WakeLayer {
  private readonly foam: TimedImages;
  private readonly sprays: RowEmitters;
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
   * the ship's screen heading, `scale` its wake size, `alpha` its brightness
   * by speed, `tint` the water colour, `tile` the fog tile.
   */
  mark(now: number, x: number, y: number, dir: { x: number; y: number }, scale: number, alpha: number, tint: number, tile: TileCoord): void {
    for (const side of [1, -1] as const) {
      const perp = sideOffset(dir, 1, side);
      const ax = -dir.x + perp.x * ARM_SPREAD;
      const ay = -dir.y + perp.y * ARM_SPREAD;
      const plen = Math.hypot(perp.x, perp.y) || 1;
      const drift = (TRACKS.wake.spreadPxPerSec * scale) / 1000;
      const s = scale / ART_SCALE;
      const img = this.foam.spawn(now, (im, age) => {
        const t = age / TRACKS.wake.lifeMs;
        if (t >= 1) return false;
        const d = drift * age;
        im.setPosition(x + (perp.x / plen) * d, y + (perp.y / plen) * d)
          .setScale(s, s * (1 + ARM_WIDEN * t))
          .setAlpha(MARK_ALPHA * alpha * (1 - t) * (1 - t * 0.5));
        if (this.recheck) im.setVisible(this.fog.isVisible(tile.tx, tile.ty));
        return true;
      });
      img.setRotation(Math.atan2(ay, ax)).setTint(tint);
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

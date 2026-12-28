import type Phaser from 'phaser';
import { TRACKS } from '../../../config/visualTracks';
import { pressureFade, sideOffset, trackAlpha, type Mark, type PrintKind } from '../../../game/tracks';
import { ART_SCALE } from '../../../iso/art/canvas';
import { lit } from '../../../iso/art/lighting/LightManager';
import { PRINT_FRAME, TRAIL_KEYS } from '../../../iso/art/trailArt';
import { tileToScreen } from '../../../iso/coordinates';
import { TimedImages } from '../combatFx/TimedImages';
import { GROUND_FX_DEPTH } from '../combatFx/fxDepths';
import { tileUnder, type FogLike } from '../wildlife/wildlifeView';

/**
 * Prints in the snow (M39): foot, hoof, wheel ruts and deer slots, lit
 * ground decals that hold, then fade over `TRACKS.lifeMs` of game time. One
 * pool of at most `TRACKS.max` holds them all (the oldest is recycled first);
 * under pool pressure the oldest prints fade out early (`pressureFade`), so a
 * recycled print is already gone and the trail's end never blinks out.
 * A print whose tile goes out of sight hides on the next fog re-check and
 * keeps ageing; it shows again if the tile is seen before it expires.
 */
export class PrintLayer {
  private readonly images: TimedImages;
  /** Images spawned so far; each print keeps its spawn number for the pressure fade. */
  private spawned = 0;
  /** Set by the system on a fog re-check frame; the ticks read it. */
  recheck = false;

  constructor(
    scene: Phaser.Scene,
    private readonly fog: FogLike,
  ) {
    this.images = new TimedImages(
      () => lit(scene.add.image(0, 0, TRAIL_KEYS.prints, 0)).setScale(1 / ART_SCALE).setDepth(GROUND_FX_DEPTH),
      TRACKS.max,
    );
  }

  /** One print at `mark` (a wheel leaves both ruts), turned along the screen direction `dir`. */
  spawn(now: number, kind: PrintKind, mark: Mark, dir: { x: number; y: number }): void {
    const p = tileToScreen(mark);
    const tile = tileUnder(mark);
    const rotation = Math.atan2(dir.y, dir.x);
    const sides: readonly (1 | -1)[] = kind === 'wheel' ? [1, -1] : [mark.side];
    for (const side of sides) {
      const o = sideOffset(dir, TRACKS.sidePx[kind], side);
      const seq = this.spawned++;
      const img = this.images.spawn(now, (im, age) => {
        const a = trackAlpha(age, TRACKS.lifeMs, TRACKS.alpha) * pressureFade(this.spawned - seq, TRACKS.max);
        if (a <= 0) return false;
        im.setAlpha(a);
        if (age === 0 || this.recheck) im.setVisible(this.fog.isVisible(tile.tx, tile.ty));
        return true;
      });
      img.setFrame(PRINT_FRAME[kind]).setPosition(p.sx + o.x, p.sy + o.y).setRotation(rotation);
    }
  }

  update(now: number): void {
    this.images.update(now);
  }

  get count(): number {
    return this.images.count;
  }

  destroy(): void {
    this.images.destroy();
  }
}

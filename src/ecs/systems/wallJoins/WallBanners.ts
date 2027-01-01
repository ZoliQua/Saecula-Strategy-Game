import type Phaser from 'phaser';
import { FLAGS } from '../../../config/visual';
import { flagOffset, flagPose } from '../../../game/flagWave';
import { gust } from '../../../game/wind';
import { ART_SCALE } from '../../../iso/art/canvas';
import { flagFrame } from '../../../iso/art/flagArt';
import { lit } from '../../../iso/art/lighting/LightManager';
import { wallBannerAnchor } from '../../../iso/art/walls/paintWall';
import { pieceHasPost } from '../../../iso/art/walls/wallPiece';
import { flagClock } from '../../../iso/flagOverlay';
import { liveView, type ViewRect } from '../../../iso/liveView';
import type { AgeId, CivId } from '../../../types';

const SCALE = 1 / ART_SCALE;

/**
 * Team banners on wall posts: the small row of the white flag-cloth strip
 * (M41) tinted with the owner's colour, flying from the pole painted on
 * post pieces in the scene's wind (frame, length and tilt from the shared
 * flag clock, as the building flags), so wall textures need no team
 * variants. Outside the live view (+ FLAGS.viewMarginPx) a banner keeps
 * its last pose (a fresh one hangs calm). Render proxies only.
 *
 * RenderSystem poses the banners before BuildingFxSystem ticks the flag clock,
 * so banners (like the hill standards) lag the building flags by one frame.
 */
export class WallBanners {
  private readonly banners = new Map<object, Phaser.GameObjects.Image>();
  /** Banners posed at least once (an unposed banner off view still gets its calm pose). */
  private readonly posed = new WeakSet<Phaser.GameObjects.Image>();
  /** The live camera view of this frame: taken by the first posted banner after beginFrame. */
  private view: ViewRect | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Starts a frame (RenderSystem, before its wall loop): the camera view is taken once, by the first banner posed. */
  beginFrame(): void {
    this.view = null;
  }

  /** Places (or hides) the banner of a wall showing `piece` in `age` and `civ`'s style. */
  sync(owner: object, sprite: Phaser.GameObjects.Sprite, piece: number, age: AgeId, civ: CivId, color: number, show: boolean): void {
    let banner = this.banners.get(owner);
    if (!pieceHasPost(piece)) {
      banner?.setVisible(false);
      return;
    }
    if (!banner) {
      banner = lit(this.scene.add.image(0, 0, FLAGS.key, flagFrame(1, 0)).setOrigin(FLAGS.origin.x, FLAGS.origin.y));
      banner.setTint(color);
      this.banners.set(owner, banner);
    }
    banner.setVisible(show);
    if (!show) return;
    const [dx, dy] = wallBannerAnchor(age, civ);
    const x = sprite.x + dx;
    const y = sprite.y + dy;
    const view = (this.view ??= liveView(this.scene.cameras.main));
    const m = FLAGS.viewMarginPx;
    const inView = x > view.x - m && x < view.right + m && y > view.y - m && y < view.bottom + m;
    if (!inView && this.posed.has(banner)) return;
    this.posed.add(banner);
    const { wave, tSec, wind } = flagClock(this.scene);
    const pose = inView
      ? flagPose(wave, flagOffset(x, y), wind.dir, wind.strength, gust(x, y, tSec, wind.dir, wind.strength))
      : flagPose(0, 0, wind.dir, 0, 1);
    banner
      .setPosition(x, y)
      .setFrame(flagFrame(1, pose.frame))
      .setScale(SCALE * pose.scaleX, SCALE)
      .setRotation(pose.rotation)
      .setDepth(sprite.depth + FLAGS.depth)
      .setAlpha(sprite.alpha);
  }

  remove(owner: object): void {
    this.banners.get(owner)?.destroy();
    this.banners.delete(owner);
  }
}

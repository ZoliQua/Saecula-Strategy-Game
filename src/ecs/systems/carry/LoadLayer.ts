import type Phaser from 'phaser';
import { LOADS } from '../../../config/visualCarry';
import { ART_SCALE } from '../../../iso/art/canvas';
import { lit } from '../../../iso/art/lighting/LightManager';
import { ImagePool } from '../combatFx/ImagePool';
import type { LoadLook } from './carryView';

/**
 * The carried loads (M42): one pooled, lit image per carrier shown this
 * frame. Keys not shown in a frame go back to the pool at `endFrame`, so a
 * unit that boards a transport or shelters in a town centre loses its load
 * with its sprite. No input: clicks and hover pass through to the unit.
 */
export class LoadLayer {
  private readonly pool: ImagePool;
  private readonly live = new Map<object, Phaser.GameObjects.Image>();
  private readonly shown = new Set<object>();

  constructor(scene: Phaser.Scene) {
    this.pool = new ImagePool(() => lit(scene.add.image(0, 0, LOADS.key, 0)).setScale(1 / ART_SCALE).setOrigin(0.5, LOADS.originY));
  }

  /** Loads shown now. */
  get count(): number {
    return this.live.size;
  }

  beginFrame(): void {
    this.shown.clear();
  }

  show(key: object, look: LoadLook): void {
    let img = this.live.get(key);
    if (!img) {
      img = this.pool.acquire();
      this.live.set(key, img);
    }
    this.shown.add(key);
    if (String(img.frame.name) !== String(look.frame)) img.setFrame(look.frame);
    img.setPosition(look.x, look.y).setDepth(look.depth).setAlpha(look.alpha).setFlipX(look.flip).setRotation(look.rotation);
  }

  /** Releases every key not shown since `beginFrame`. */
  endFrame(): void {
    for (const [key, img] of this.live) {
      if (this.shown.has(key)) continue;
      this.pool.release(img);
      this.live.delete(key);
    }
  }

  clear(): void {
    for (const img of this.live.values()) this.pool.release(img);
    this.live.clear();
    this.shown.clear();
  }

  destroy(): void {
    this.live.clear();
    this.shown.clear();
    this.pool.destroy();
  }
}

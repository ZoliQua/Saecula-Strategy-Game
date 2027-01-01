import type Phaser from 'phaser';
import { SNOW_OVERLAY } from '../../../config/visual';
import { lit } from '../../../iso/art/lighting/LightManager';
import { BUILDING_LIGHT, isWonderStageKey } from '../../../iso/buildingTextures';
import { showsTexture } from '../../../iso/damageTextures';
import { hasSnowOverlay, snowOverlayTexture } from '../../../iso/snowTextures';
import type { Entity } from '../../components';
import type { EcsWorld } from '../../world';
import { ImagePool } from '../combatFx/ImagePool';

type Sprite = Phaser.GameObjects.Sprite;
type Image = Phaser.GameObjects.Image;

/** Buildings this far outside the camera view get no snow (world px). */
const VIEW_MARGIN = 160;

/**
 * Snow on the roofs of finished buildings, walls, Wonders (their
 * scaffolding stages too) and landmarks in winter (M37): one pooled,
 * lit overlay image per visible building near the view, its alpha the
 * season's snow amount (gradual over the season blend). At amount 0
 * nothing is painted and every image is back in the pool, so summer
 * costs nothing. Below the damage overlay (fire and soot stay on top).
 * Cosmetic only; reads the ECS, never writes it.
 */
export class BuildingSnow {
  private amount = 0;
  private readonly shown = new Map<Entity, Image>();
  private readonly pool: ImagePool;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    world: EcsWorld,
  ) {
    this.pool = new ImagePool(() => lit(scene.add.image(0, 0, '__DEFAULT')));
    this.unsubscribe = world.with('building').onEntityRemoved.subscribe((e) => this.release(e));
  }

  /** The season's snow amount, 0..1 (SeasonDirector onSnow). */
  sync(amount: number): void {
    this.amount = Math.max(0, Math.min(1, amount));
    if (this.amount === 0) for (const e of [...this.shown.keys()]) this.release(e);
  }

  update(world: EcsWorld): void {
    if (this.amount === 0) return;
    const view = this.scene.cameras.main.worldView;
    const inUse = new Set<string>();
    for (const img of this.shown.values()) inUse.add(img.texture.key);
    let budget = SNOW_OVERLAY.paintPerFrame;
    for (const e of world.with('building')) {
      const sprite = e.sprite;
      const key = sprite?.texture.key;
      // A rising site is cropped and fading; the Wonder shows whole scaffolding stages instead.
      const rising = e.underConstruction !== undefined && !(key && isWonderStageKey(key));
      if (!sprite || !key || e.dying || rising || !sprite.visible || !nearView(sprite, view)) {
        this.release(e);
        continue;
      }
      const painted = hasSnowOverlay(this.scene, key);
      const snow = snowOverlayTexture(this.scene, key, BUILDING_LIGHT.get(key)?.roofs ?? [], inUse, painted || budget > 0);
      if (!painted && snow) budget--;
      if (!snow) {
        this.release(e);
        continue;
      }
      inUse.add(snow);
      this.place(e, sprite, snow);
    }
  }

  private place(e: Entity, sprite: Sprite, key: string): void {
    let img = this.shown.get(e);
    if (!img) {
      img = this.pool.acquire();
      this.shown.set(e, img);
    }
    // Compare texture objects, not keys: a pruned overlay may be repainted under the same key.
    if (!showsTexture(img, this.scene.textures, key)) img.setTexture(key);
    img.setOrigin(sprite.originX, sprite.originY).setFlipX(sprite.flipX);
    img.setDisplaySize(sprite.displayWidth, sprite.displayHeight);
    img.setPosition(sprite.x, sprite.y).setRotation(sprite.rotation);
    img.setDepth(sprite.depth + 0.0005).setAlpha(this.amount * sprite.alpha);
  }

  private release(e: Entity): void {
    const img = this.shown.get(e);
    if (!img) return;
    // Let go of the overlay texture so pruning can't leave a pooled image pointing at a destroyed one.
    this.pool.release(img.setTexture('__DEFAULT'));
    this.shown.delete(e);
  }

  destroy(): void {
    this.unsubscribe();
    this.pool.destroy();
    this.shown.clear();
  }
}

function nearView(sprite: Sprite, view: Phaser.Geom.Rectangle): boolean {
  const m = VIEW_MARGIN + sprite.displayWidth / 2;
  return sprite.x > view.x - m && sprite.x < view.right + m && sprite.y > view.y - VIEW_MARGIN && sprite.y - sprite.displayHeight < view.bottom + VIEW_MARGIN;
}

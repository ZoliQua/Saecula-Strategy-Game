import type Phaser from 'phaser';
import { SCAFFOLD } from '../../../config/visual';
import { lit } from '../../../iso/art/lighting/LightManager';
import { BUILDING_LIGHT, isWonderStageKey } from '../../../iso/buildingTextures';
import { showsTexture } from '../../../iso/damageTextures';
import { liveView, type ViewRect } from '../../../iso/liveView';
import { releaseAllScaffold, scaffoldKeyFor, scaffoldTexture } from '../../../iso/scaffoldTextures';
import type { Entity } from '../../components';
import type { EcsWorld } from '../../world';
import { ImagePool } from '../combatFx/ImagePool';
import { FrameBudget } from './frameBudget';
import { fadeOutAlpha, ghostCrop, scaffoldCrop, wantsScaffold } from './scaffoldLook';

type Sprite = Phaser.GameObjects.Sprite;
type Image = Phaser.GameObjects.Image;

interface Site {
  scaffold: Image | null;
  ghost: Image | null;
  /** Real time the building was finished (the scaffold fades out from then). */
  doneAt: number | null;
}

/**
 * Timber scaffolding over rising buildings (M41): a pooled, lit overlay
 * painted from the building's own silhouette, cropped to the work front
 * (scaffoldCrop) so it rises with the cropped sprite, and a faint tinted
 * ghost of the not yet built rows. After completion the scaffold stays at
 * full height and fades out over SCAFFOLD.fadeOutMs; a destroyed site
 * loses it at once (its plate collapses with it). Walls, farms, small
 * frames and Wonders (their own stages) get none. Overlays are painted
 * within SCAFFOLD.paintBudgetMs a frame; nothing shows until one is ready.
 * Cosmetic only; reads the ECS, never writes it.
 */
export class BuildingScaffold {
  private readonly sites = new Map<Entity, Site>();
  private readonly pool: ImagePool;
  private readonly budget = new FrameBudget(SCAFFOLD.paintBudgetMs);
  private readonly unsubscribe: () => void;
  private enabled = true;
  /**
   * Real time a scaffolded site (in view or not) or a fading scaffold was last
   * seen: the pool and the overlay textures go only after SCAFFOLD.fadeOutMs
   * without any, so scrolling away from a rising building does not repaint it.
   */
  private lastSeen = -Infinity;
  private holding = false;

  constructor(
    private readonly scene: Phaser.Scene,
    world: EcsWorld,
  ) {
    this.pool = new ImagePool(() => lit(scene.add.image(0, 0, '__DEFAULT')));
    this.unsubscribe = world.with('building').onEntityRemoved.subscribe((e) => this.release(e));
  }

  /** Dev only (perf baseline): false shows no scaffold or ghost and frees them. */
  setDevEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.clear();
  }

  /** Scaffold and ghost images shown. */
  stats(): { scaffolds: number; ghosts: number } {
    let scaffolds = 0;
    let ghosts = 0;
    for (const s of this.sites.values()) {
      if (s.scaffold) scaffolds++;
      if (s.ghost) ghosts++;
    }
    return { scaffolds, ghosts };
  }

  update(world: EcsWorld, realNow: number): void {
    if (!this.enabled) return;
    const view = liveView(this.scene.cameras.main);
    const inUse = new Set<string>();
    for (const s of this.sites.values()) if (s.scaffold) inUse.add(s.scaffold.texture.key);
    this.budget.begin();
    for (const e of world.with('building')) {
      const sprite = e.sprite;
      const key = sprite?.texture.key;
      if (!sprite || !key || e.dying) {
        this.release(e);
        continue;
      }
      const uc = e.underConstruction;
      if (!uc) {
        this.fadeOut(e, sprite, realNow);
        continue;
      }
      if (isWonderStageKey(key) || !wantsScaffold(e.building.type, sprite.frame.height)) {
        this.release(e);
        continue;
      }
      // Still rising, even off view or in fog: keep the pool and the overlays.
      this.lastSeen = realNow;
      this.holding = true;
      if (!sprite.visible || !nearView(sprite, view)) {
        this.release(e);
        continue;
      }
      const roofs = BUILDING_LIGHT.get(key)?.roofs ?? [];
      const overlay = scaffoldTexture(this.scene, key, e.building.footprint.width, inUse, this.budget.more, roofs);
      if (!overlay) {
        // Not painted yet (or a re-skin's new overlay is not ready): plate and rising sprite only.
        this.release(e);
        continue;
      }
      inUse.add(overlay);
      const t = Math.min(1, uc.elapsed / uc.totalTime);
      const site = this.siteOf(e);
      site.doneAt = null;
      this.placeScaffold(site, sprite, overlay, t, sprite.alpha);
      this.placeGhost(site, sprite, t);
    }
    if (this.holding && this.sites.size === 0 && realNow - this.lastSeen > SCAFFOLD.fadeOutMs) this.clear();
  }

  private fadeOut(e: Entity, sprite: Sprite, realNow: number): void {
    const site = this.sites.get(e);
    if (!site?.scaffold) {
      this.release(e);
      return;
    }
    site.doneAt ??= realNow;
    const a = fadeOutAlpha(realNow - site.doneAt);
    // An age-up or a pruned overlay within the fade: the scaffold no longer fits the sprite.
    const key = site.scaffold.texture.key;
    const fits = key === scaffoldKeyFor(sprite.texture.key) && this.scene.textures.exists(key);
    if (a <= 0 || !sprite.visible || !fits) {
      this.release(e);
      return;
    }
    this.lastSeen = realNow;
    this.dropGhost(site);
    this.placeScaffold(site, sprite, key, 1, a * sprite.alpha);
  }

  private siteOf(e: Entity): Site {
    let site = this.sites.get(e);
    if (!site) {
      site = { scaffold: null, ghost: null, doneAt: null };
      this.sites.set(e, site);
    }
    return site;
  }

  private placeScaffold(site: Site, sprite: Sprite, key: string, t: number, alpha: number): void {
    const img = (site.scaffold ??= this.pool.acquire());
    // Compare texture objects, not keys: a pruned overlay may be repainted under the same key.
    if (!showsTexture(img, this.scene.textures, key)) img.setTexture(key);
    const crop = scaffoldCrop(sprite.frame.height, t);
    img.setCrop(0, crop.y, img.frame.width, crop.h);
    match(img, sprite).setDepth(sprite.depth + SCAFFOLD.depth).setAlpha(alpha);
  }

  private placeGhost(site: Site, sprite: Sprite, t: number): void {
    const rows = ghostCrop(sprite.frame.height, t);
    if (SCAFFOLD.ghost.alpha <= 0 || rows.h <= 0) {
      this.dropGhost(site);
      return;
    }
    const img = (site.ghost ??= this.pool.acquire());
    if (!showsTexture(img, this.scene.textures, sprite.texture.key)) img.setTexture(sprite.texture.key);
    img.setCrop(0, rows.y, sprite.frame.width, rows.h);
    img.setTintFill(SCAFFOLD.ghost.tint);
    match(img, sprite).setDepth(sprite.depth + SCAFFOLD.ghost.depth).setAlpha(SCAFFOLD.ghost.alpha);
  }

  private dropGhost(site: Site): void {
    if (!site.ghost) return;
    this.free(site.ghost);
    site.ghost = null;
  }

  private free(img: Image): void {
    // Let go of the overlay texture so pruning can't leave a pooled image pointing at a destroyed one.
    img.setCrop().clearTint();
    this.pool.release(img.setTexture('__DEFAULT'));
  }

  private release(e: Entity): void {
    const site = this.sites.get(e);
    if (!site) return;
    if (site.scaffold) this.free(site.scaffold);
    if (site.ghost) this.free(site.ghost);
    this.sites.delete(e);
  }

  /** Frees every image and overlay texture. */
  private clear(): void {
    for (const e of [...this.sites.keys()]) this.release(e);
    this.pool.destroy();
    releaseAllScaffold(this.scene);
    this.holding = false;
  }

  destroy(): void {
    this.unsubscribe();
    this.sites.clear();
    this.pool.destroy();
    releaseAllScaffold(this.scene);
  }
}

function match(img: Image, sprite: Sprite): Image {
  img.setOrigin(sprite.originX, sprite.originY).setFlipX(sprite.flipX);
  img.setDisplaySize(sprite.displayWidth, sprite.displayHeight);
  return img.setPosition(sprite.x, sprite.y).setRotation(sprite.rotation);
}

function nearView(sprite: Sprite, view: ViewRect): boolean {
  const vm = SCAFFOLD.viewMarginPx;
  const m = vm + sprite.displayWidth / 2;
  return sprite.x > view.x - m && sprite.x < view.right + m && sprite.y > view.y - vm && sprite.y - sprite.displayHeight < view.bottom + vm;
}

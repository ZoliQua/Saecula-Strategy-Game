import type Phaser from 'phaser';
import { FLAGS } from '../../../config/visual';
import { playerColor } from '../../../game/Player';
import { BUILDING_LIGHT, isWonderStageKey } from '../../../iso/buildingTextures';
import { FlagOverlay } from '../../../iso/flagOverlay';
import { liveView } from '../../../iso/liveView';
import type { Entity } from '../../components';
import type { EcsWorld } from '../../world';

interface Flown {
  key: string;
  color: number;
  /** The sprite the cloths follow (a re-created sprite re-attaches them). */
  sprite: object;
}

/**
 * Team flags flying in the wind on finished buildings (M41): the painter's
 * flag anchors of the sprite's texture get a FlagOverlay cloth each. Only
 * visible buildings show them (the renderer's fog rule), and only those
 * inside the camera view (+ FLAGS.viewMarginPx) wave, at most
 * FLAGS.maxInView cloths, the nearest to the camera centre first; the rest
 * hold still. Rising sites show none (a Wonder's scaffolding stages do).
 * Cosmetic only; reads the ECS, never writes it.
 */
export class BuildingFlags {
  private readonly overlay: FlagOverlay;
  private readonly flown = new Map<Entity, Flown>();
  private readonly unsubscribe: () => void;
  private devWaving = true;
  /** Reused every frame: the in-view buildings that may wave, with their distance to the view centre. */
  private readonly wavers: Array<{ e: Entity; d: number }> = [];

  constructor(
    private readonly scene: Phaser.Scene,
    world: EcsWorld,
  ) {
    this.overlay = new FlagOverlay(scene);
    this.unsubscribe = world.with('building').onEntityRemoved.subscribe((e) => this.release(e));
  }

  /** Dev only (perf baseline): false holds every cloth still. */
  setDevWaving(on: boolean): void {
    this.devWaving = on;
  }

  /** Cloths shown and waving. */
  stats(): { shown: number; waving: number } {
    return this.overlay.count();
  }

  update(world: EcsWorld): void {
    const cam = this.scene.cameras.main;
    const view = liveView(cam);
    const m = FLAGS.viewMarginPx;
    const cx = view.x + view.width / 2;
    const cy = view.y + view.height / 2;
    const wavers = this.wavers;
    let n = 0;
    let cloths = 0;
    for (const e of world.with('building')) {
      const sprite = e.sprite;
      const key = sprite?.texture.key;
      const anchors = key ? BUILDING_LIGHT.get(key)?.flags : undefined;
      if (!sprite || !key || !anchors || anchors.length === 0) {
        this.release(e);
        continue;
      }
      const color = playerColor(e.owner?.playerId ?? 1);
      const was = this.flown.get(e);
      // A re-skin (age-up) brings new anchors, a conversion a new colour, a new sprite a new target.
      if (was?.key !== key || was.color !== color || was.sprite !== sprite) {
        this.overlay.attach(e, sprite, anchors, color);
        this.flown.set(e, { key, color, sprite });
      }
      const show = sprite.visible && !e.dying && (!e.underConstruction || isWonderStageKey(key));
      const half = sprite.displayWidth / 2 + m;
      const inView =
        sprite.x > view.x - half && sprite.x < view.right + half && sprite.y > view.y - m && sprite.y - sprite.displayHeight < view.bottom + m;
      if (show && inView && this.devWaving) {
        const d = (sprite.x - cx) ** 2 + (sprite.y - cy) ** 2;
        const w = wavers[n];
        if (w) {
          w.e = e;
          w.d = d;
        } else wavers.push({ e, d });
        n++;
        cloths += anchors.length;
      } else this.overlay.pose(e, show, false);
    }
    wavers.length = n;
    if (cloths > FLAGS.maxInView) wavers.sort((a, b) => a.d - b.d);
    let waving = 0;
    for (const { e } of wavers) {
      const n = this.overlay.anchorsOf(e);
      const wave = waving + n <= FLAGS.maxInView;
      if (wave) waving += n;
      this.overlay.pose(e, true, wave);
    }
  }

  private release(e: Entity): void {
    if (!this.flown.delete(e)) return;
    this.overlay.detach(e);
  }

  destroy(): void {
    this.unsubscribe();
    this.flown.clear();
    this.overlay.destroy();
  }
}

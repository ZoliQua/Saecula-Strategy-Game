import type Phaser from 'phaser';
import { BIRDS } from '../../../config/visualWildlife';
import { BirdPlanner, flightPoint, visibleAt, type BirdInput, type Flight } from '../../../game/birds';
import { screenToTile } from '../../../iso/coordinates';
import type { ViewRect } from '../../../iso/liveView';
import { ART_SCALE } from '../../../iso/art/canvas';
import { WILDLIFE_KEYS } from '../../../iso/art/wildlifeArt';
import { inView, tileUnder, type FogLike } from './wildlifeView';

/** Above the ambient motes (8 500), under the weather particles (9 000). */
const BIRD_DEPTH = 8_600;
/** A circling flock fades in and out over this long (no pop at either end of its life). */
const FADE_MS = 700;

/** Display scale of a bird image at camera `zoom` (textures are painted at ART_SCALE). */
export function birdScale(zoom: number): number {
  return Math.max(1, BIRDS.minScreenScale / Math.max(zoom, 0.01)) / ART_SCALE;
}

interface BirdSprite {
  readonly bird: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
}

/**
 * The crow and gull flights in the camera view (M38): the planner spawns
 * them, this layer advances them on game time (a paused game freezes them)
 * and draws each bird with its faint ground shadow. A bird shows only over
 * ground the viewer sees right now. Sprites come from a fixed-size pool
 * (BIRDS.maxFlocks × the largest flock), created once.
 */
export class BirdLayer {
  private readonly planner: BirdPlanner;
  private readonly flights: Flight[] = [];
  private readonly pool: BirdSprite[] = [];

  constructor(scene: Phaser.Scene, seed: number) {
    this.planner = new BirdPlanner(seed);
    const size = BIRDS.maxFlocks * BIRDS.flock[1];
    for (let i = 0; i < size; i++) {
      // Unlit: the birds are in the air, not on the lit ground plane.
      const bird = scene.add.image(0, 0, WILDLIFE_KEYS.crow, 0).setDepth(BIRD_DEPTH).setScale(1 / ART_SCALE).setVisible(false);
      // Painted at ART_SCALE; the shadow keeps its world size at every zoom.
      const shadow = scene.add.image(0, 0, WILDLIFE_KEYS.shadow).setScale(1 / ART_SCALE).setVisible(false);
      this.pool.push({ bird, shadow });
    }
  }

  /** Flights in the air now. */
  get active(): number {
    return this.flights.length;
  }

  update(gameMs: number, input: Omit<BirdInput, 'active'>, fog: FogLike, view: ViewRect, zoom = 1): void {
    // Zoom floor: zoomed far out a bird keeps a readable size on screen.
    const scale = birdScale(zoom);
    for (const f of this.planner.update(gameMs, { ...input, active: this.flights.length })) this.flights.push(f);
    for (const f of this.flights) f.ageMs += gameMs;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      if (f && f.ageMs >= f.lifeMs) this.flights.splice(i, 1);
    }
    let n = 0;
    for (const f of this.flights) {
      const fade = f.path === 'circle' || f.rises ? Math.min(1, f.ageMs / FADE_MS, f.path === 'circle' ? (f.lifeMs - f.ageMs) / FADE_MS : 1) : 1;
      for (let b = 0; b < f.birds.length; b++) {
        const s = this.pool[n];
        if (!s) break;
        const p = flightPoint(f, b);
        // The bird shows over seen ground (the tile under its drawn position); its shadow only where that lands on seen ground.
        const under = tileUnder(screenToTile({ sx: p.x, sy: p.y }));
        if (!visibleAt(fog, under.tx, under.ty) || !inView(view, p.x, p.y)) continue;
        const ground = tileUnder(screenToTile({ sx: p.groundX, sy: p.groundY }));
        n++;
        s.bird
          .setTexture(WILDLIFE_KEYS[f.kind], p.frame)
          .setFlipX(p.flip)
          .setScale(scale)
          .setPosition(p.x, p.y)
          .setAlpha(fade)
          .setVisible(true);
        s.shadow
          .setPosition(p.groundX, p.groundY)
          .setDepth(ground.tx + ground.ty + 0.2)
          .setAlpha(BIRDS.shadowAlpha * fade)
          .setVisible(visibleAt(fog, ground.tx, ground.ty));
      }
    }
    for (let i = n; i < this.pool.length; i++) this.hide(this.pool[i]);
  }

  /** Every bird hidden and every flight dropped (the display toggle). */
  clear(): void {
    this.flights.length = 0;
    for (const s of this.pool) this.hide(s);
  }

  private hide(s: BirdSprite | undefined): void {
    if (!s || !s.bird.visible) return;
    s.bird.setVisible(false);
    s.shadow.setVisible(false);
  }

  destroy(): void {
    for (const s of this.pool) {
      s.bird.destroy();
      s.shadow.destroy();
    }
    this.pool.length = 0;
  }
}

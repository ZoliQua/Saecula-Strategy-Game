import Phaser from 'phaser';
import { FORGE_SPARKS } from '../../../config/visual';
import { BUILDING_LIGHT } from '../../../iso/buildingTextures';
import { liveView } from '../../../iso/liveView';
import { FX_KEYS } from '../../../iso/textures';
import type { EcsWorld } from '../../world';
import { forgeAnchors, frontCorner } from './forgeAnchors';

/** Same layer as the chimney smoke (AmbientFxSystem). */
const FX_DEPTH = 8_500;

const span = ([min, max]: readonly [number, number]) => ({ min, max });

/**
 * Sparks thrown over working forges and furnaces (M41): every
 * FORGE_SPARKS.everyMs (each building at its own phase) a small burst at
 * the painter's forge / furnace light anchors of finished, visible
 * buildings inside the live view. One additive emitter for all.
 * Cosmetic only; reads the ECS, never writes it.
 */
export class ForgeSparks {
  private readonly emitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly anchors = new Map<string, Array<readonly [number, number]>>();
  /** Per-building phase offsets (ms), handed out in the order buildings are first seen. */
  private readonly phase = new WeakMap<object, number>();
  private seen = 0;
  private last = -1;
  private enabled = true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
  ) {
    this.emitter = scene.add
      .particles(0, 0, FX_KEYS.spark, {
        emitting: false,
        lifespan: span(FORGE_SPARKS.lifeMs),
        speedX: span(FORGE_SPARKS.speedX),
        speedY: span(FORGE_SPARKS.speedY),
        gravityY: FORGE_SPARKS.gravityY,
        scale: { start: FORGE_SPARKS.scale[1], end: FORGE_SPARKS.scale[0] },
        alpha: { start: 1, end: 0 },
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(FX_DEPTH + 1);
  }

  /** Dev only: false throws no sparks (and clears the live ones). */
  setDevEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.emitter.killAll();
  }

  /** Live sparks. */
  count(): number {
    return this.emitter.getAliveParticleCount();
  }

  update(now: number): void {
    const prev = this.last;
    this.last = now;
    if (!this.enabled || prev < 0 || now <= prev) return;
    const view = liveView(this.scene.cameras.main);
    const m = FORGE_SPARKS.viewMarginPx;
    for (const e of this.world.with('building', 'position')) {
      const sprite = e.sprite;
      if (!sprite || e.dying || e.underConstruction || !sprite.visible) continue;
      const anchors = this.anchorsOf(sprite.texture.key);
      if (anchors.length === 0) continue;
      const off = this.phaseOf(e);
      if (Math.floor((now + off) / FORGE_SPARKS.everyMs) === Math.floor((prev + off) / FORGE_SPARKS.everyMs)) continue;
      const c = frontCorner(e);
      if (c.sx < view.x - m || c.sx > view.right + m || c.sy < view.y - m || c.sy - sprite.displayHeight > view.bottom + m) continue;
      this.burst(c, anchors);
    }
  }

  private burst(c: { sx: number; sy: number }, anchors: ReadonlyArray<readonly [number, number]>): void {
    for (const [dx, dy] of anchors) {
      const n = Phaser.Math.Between(FORGE_SPARKS.burst[0], FORGE_SPARKS.burst[1]);
      this.emitter.emitParticleAt(c.sx + dx, c.sy + dy - FORGE_SPARKS.liftPx, n);
    }
  }

  private phaseOf(e: object): number {
    let p = this.phase.get(e);
    if (p === undefined) {
      p = (this.seen++ * 337) % FORGE_SPARKS.everyMs;
      this.phase.set(e, p);
    }
    return p;
  }

  private anchorsOf(key: string): ReadonlyArray<readonly [number, number]> {
    let a = this.anchors.get(key);
    if (!a) {
      const info = BUILDING_LIGHT.get(key);
      if (!info) return [];
      a = forgeAnchors(info.lights);
      this.anchors.set(key, a);
    }
    return a;
  }

  destroy(): void {
    this.emitter.destroy();
    this.anchors.clear();
  }
}

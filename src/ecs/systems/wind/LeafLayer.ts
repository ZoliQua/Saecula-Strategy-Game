import type Phaser from 'phaser';
import { WIND } from '../../../config/visual';
import { ART_SCALE } from '../../../iso/art/canvas';
import { LEAF_FRAMES, LEAF_KEY } from '../../../iso/art/leafArt';
import { RowEmitters } from '../combatFx/RowEmitters';

type Particle = Phaser.GameObjects.Particles.Particle;

const DEG = Math.PI / 180;
const L = WIND.leaves;
const SCALE = 1 / ART_SCALE;
const FRAMES = Array.from({ length: LEAF_FRAMES }, (_, i) => i);

/** Size multiplier at camera `zoom`: 1 at and above `holdSizeBelowZoom`, then growing so the screen size holds. */
export function leafZoomScale(zoom: number): number {
  return Number.isFinite(zoom) && zoom > 0 ? Math.max(1, L.holdSizeBelowZoom / zoom) : 1;
}

/** A per-leaf constant in [0, 1) from its (random) lifespan: its spread, spin and flutter phase. */
const trait = (p: Particle, k: number): number => {
  const v = Math.sin(p.life * k) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Falling autumn leaves (M40): unlit particles on the leaf strip, row-sorted
 * with the forest (each leaf draws on its tree's row). Each leaf drifts with
 * the wind (±25 % spread), falls, flutters side to side, spins and tumbles
 * (its height follows |cos|, so it flashes edge-on and back), and fades
 * out over the last 30 % of its life. Phaser pools the particles; the
 * emitters are made once, on the first leaf.
 */
export class LeafLayer {
  private readonly rows: RowEmitters;
  private readonly emitters: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
  private vx = 0;
  private vy = 0;

  constructor(scene: Phaser.Scene) {
    this.rows = new RowEmitters(() => {
      const e = scene.add.particles(0, 0, LEAF_KEY, {
        emitting: false,
        frame: FRAMES,
        lifespan: { min: L.lifeMs[0], max: L.lifeMs[1] },
        speed: 0,
        gravityY: 0,
        scale: SCALE,
        rotate: { min: 0, max: 360 },
        tint: { onEmit: () => L.tints[Math.floor(Math.random() * L.tints.length)] ?? L.tints[0] },
        // Fades in out of the crown, out over the last 30 % of the life.
        alpha: { onUpdate: (_p, _k, t) => Math.min(1, t * 10, (1 - t) / 0.3) },
      });
      this.emitters.push(e);
      return e;
    });
  }

  /** The mean leaf velocity now (world px/s, `leafVelocity`). */
  setWind(vx: number, vy: number): void {
    this.vx = vx;
    this.vy = vy;
  }

  /** One leaf at (x, y), drawn on the row of world y `depthY` (its tree's base). */
  emit(x: number, y: number, depthY: number): void {
    this.rows.emitParticleAt(x, y, 1, depthY);
  }

  /** Per frame (scene time, s; real frame ms; camera zoom): drift, flutter, spin, tumble and size. A paused scene skips it, so leaves freeze. */
  update(tSec: number, dtMs: number, zoom = 1): void {
    const dt = dtMs / 1000;
    const size = SCALE * leafZoomScale(zoom);
    for (const e of this.emitters) {
      if (e.getAliveParticleCount() === 0) continue;
      e.forEachAlive((p) => {
        const spread = 0.75 + 0.5 * trait(p, 12.9898);
        const phase = trait(p, 78.233) * Math.PI * 2;
        p.velocityX = this.vx * spread + Math.sin(tSec * L.flutterRate + phase) * L.flutterPxPerSec;
        p.velocityY = this.vy * (0.75 + 0.5 * trait(p, 39.346));
        const s = trait(p, 4.1414);
        const spin = (L.spinDegPerSec[0] + (L.spinDegPerSec[1] - L.spinDegPerSec[0]) * s) * (s < 0.5 ? -1 : 1);
        p.angle = (p.angle + spin * dt) % 360;
        p.rotation = p.angle * DEG;
        // Tumble: the leaf turns edge-on and back, its height following |cos|.
        const omega = L.tumbleRate[0] + (L.tumbleRate[1] - L.tumbleRate[0]) * trait(p, 26.651);
        p.scaleX = size;
        p.scaleY = size * Math.max(L.tumbleMin, Math.abs(Math.cos(phase * 1.7 + omega * tSec)));
      }, this);
    }
  }

  alive(): number {
    let n = 0;
    for (const e of this.emitters) n += e.getAliveParticleCount();
    return n;
  }

  /** Removes every falling leaf (the toggle, the dev switch). */
  clear(): void {
    for (const e of this.emitters) e.killAll();
  }

  destroy(): void {
    this.rows.destroy();
    this.emitters.length = 0;
  }
}

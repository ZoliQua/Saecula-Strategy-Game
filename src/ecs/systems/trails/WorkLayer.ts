import Phaser from 'phaser';
import { WORK_FX } from '../../../config/visualTracks';
import type { WorkLook } from '../../../game/workFx';
import { ART_SCALE } from '../../../iso/art/canvas';
import { BIT_FRAME, TRAIL_KEYS } from '../../../iso/art/trailArt';
import { FX_KEYS } from '../../../iso/textures';
import { RowEmitters } from '../combatFx/RowEmitters';

type Config = Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;

/** Per look: how the bits fly (upward is angle 270). Painted at ART_SCALE, shown at world size. */
const LOOKS: Record<WorkLook, Config> = {
  // Wood chips: a quick spray to the sides, spinning, falling fast.
  wood: { lifespan: { min: 480, max: 720 }, speed: { min: 30, max: 62 }, angle: { min: 210, max: 330 }, gravityY: 240, rotate: { min: 0, max: 360 } },
  // Stone flecks: short and low.
  stone: { lifespan: { min: 320, max: 520 }, speed: { min: 22, max: 48 }, angle: { min: 205, max: 335 }, gravityY: 280, rotate: { min: 0, max: 360 } },
  // Leaves: slow and floaty.
  leaf: { lifespan: { min: 700, max: 1000 }, speed: { min: 14, max: 32 }, angle: { min: 220, max: 320 }, gravityY: 60, rotate: { start: 0, end: 220 } },
  // Chaff: light straw, drifting.
  chaff: { lifespan: { min: 600, max: 900 }, speed: { min: 18, max: 38 }, angle: { min: 215, max: 325 }, gravityY: 90, rotate: { start: 0, end: 300 } },
  // Splash: drops in a small upward fan.
  splash: { lifespan: { min: 380, max: 600 }, speed: { min: 34, max: 60 }, angle: { min: 245, max: 295 }, gravityY: 210 },
};

/**
 * Work particles (M39): chips, stone flecks with a gold spark, leaves,
 * chaff and splashes thrown up on a worker's down-stroke. Each look has its
 * own row-sorted emitter pool, made on first use; Phaser pools the particles.
 */
export class WorkLayer {
  private readonly pools = new Map<WorkLook, RowEmitters>();
  private sparks: RowEmitters | null = null;
  private spray: RowEmitters | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  /** One burst of `look` at (x, y). */
  burst(look: WorkLook, x: number, y: number): void {
    this.pool(look).emitParticleAt(x, y, WORK_FX.counts[look]);
    if (look === 'stone') this.sparkPool().emitParticleAt(x, y, WORK_FX.goldSparks);
    if (look === 'splash') this.sprayPool().emitParticleAt(x, y + 1, 1);
  }

  private make(key: string, frame: number | undefined, cfg: Config): RowEmitters {
    return new RowEmitters(() =>
      this.scene.add.particles(0, 0, key, { emitting: false, ...(frame === undefined ? {} : { frame }), scale: 1 / ART_SCALE, alpha: { start: 1, end: 0.3 }, ...cfg }),
    );
  }

  private pool(look: WorkLook): RowEmitters {
    let p = this.pools.get(look);
    if (!p) {
      const frame = look === 'splash' ? BIT_FRAME.drop : BIT_FRAME[look];
      p = this.make(TRAIL_KEYS.bits, frame, LOOKS[look]);
      this.pools.set(look, p);
    }
    return p;
  }

  private sparkPool(): RowEmitters {
    return (this.sparks ??= this.make(FX_KEYS.spark, undefined, {
      lifespan: { min: 160, max: 320 },
      speed: { min: 30, max: 80 },
      angle: { min: 210, max: 330 },
      gravityY: 240,
      scale: { start: 0.35, end: 0 },
      alpha: 1,
      blendMode: Phaser.BlendModes.ADD,
    }));
  }

  private sprayPool(): RowEmitters {
    return (this.spray ??= this.make(TRAIL_KEYS.spray, undefined, {
      lifespan: { min: 300, max: 480 },
      speedX: { min: -10, max: 10 },
      speedY: { min: -22, max: -10 },
      gravityY: 60,
      scale: { start: 0.6, end: 0.25 },
      alpha: { start: 0.8, end: 0 },
    }));
  }

  destroy(): void {
    for (const p of this.pools.values()) p.destroy();
    this.pools.clear();
    this.sparks?.destroy();
    this.spray?.destroy();
    this.sparks = null;
    this.spray = null;
  }
}

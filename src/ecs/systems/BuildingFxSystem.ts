import type Phaser from 'phaser';
import type { FogOfWarData } from '../../map/FogOfWarData';
import type { EcsWorld } from '../world';
import { BuildingEmitters } from './buildingFx/BuildingEmitters';
import { BuildingFires } from './buildingFx/BuildingFires';
import { BuildingSnow } from './buildingFx/BuildingSnow';
import { Collapses } from './buildingFx/Collapses';
import { HammerDust } from './buildingFx/HammerDust';

/**
 * Cosmetic building effects, read from the ECS (never written): damage
 * states (cracks, soot, smoke, fire with flickering light), the collapse
 * of destroyed buildings with their lingering rubble, and hammer dust
 * from builders, and snow on roofs in winter (M37). Runs after RenderSystem so it can pose the building
 * sprites it positioned this frame.
 */
export class BuildingFxSystem {
  private readonly fx: BuildingEmitters;
  private readonly fires: BuildingFires;
  private readonly collapses: Collapses;
  private readonly hammer: HammerDust;
  private readonly snow: BuildingSnow;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
  ) {
    this.fx = new BuildingEmitters(scene);
    this.fires = new BuildingFires(scene, world, this.fx);
    this.collapses = new Collapses(scene, world, this.fx, this.fires);
    this.hammer = new HammerDust(scene, world, this.fx);
    this.snow = new BuildingSnow(scene, world);
  }

  /** The season's snow amount on roofs, 0..1 (SeasonDirector onSnow). */
  setSnow(amount: number): void {
    this.snow.sync(amount);
  }

  setFogContext(fog: FogOfWarData): void {
    this.collapses.setFogContext(fog);
  }

  update(deltaMs: number): void {
    const now = this.scene.time.now;
    this.fires.update(this.world, now);
    this.snow.update(this.world);
    this.collapses.update(now, deltaMs);
    this.hammer.update(this.world, now);
  }

  destroy(): void {
    this.snow.destroy();
    this.hammer.destroy();
    this.collapses.destroy();
    this.fires.destroy();
    this.fx.destroy();
  }
}

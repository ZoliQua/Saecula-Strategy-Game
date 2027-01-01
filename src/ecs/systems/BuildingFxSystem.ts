import type Phaser from 'phaser';
import { tickFlagClock } from '../../iso/flagOverlay';
import { scaffoldOverlayCount } from '../../iso/scaffoldTextures';
import type { FogOfWarData } from '../../map/FogOfWarData';
import type { EcsWorld } from '../world';
import { BuildingEmitters } from './buildingFx/BuildingEmitters';
import { BuildingFires } from './buildingFx/BuildingFires';
import { BuildingFlags } from './buildingFx/BuildingFlags';
import { BuildingScaffold } from './buildingFx/BuildingScaffold';
import { BuildingSnow } from './buildingFx/BuildingSnow';
import { Collapses } from './buildingFx/Collapses';
import { ForgeSparks } from './buildingFx/ForgeSparks';
import { HammerDust } from './buildingFx/HammerDust';

/** What the building-life dev hook reports (window.__buildfx, M41). */
export interface BuildingLifeStats {
  scaffolds: number;
  ghosts: number;
  scaffoldTextures: number;
  flagsShown: number;
  flagsWaving: number;
  sparks: number;
  on: boolean;
}

/**
 * Cosmetic building effects, read from the ECS (never written): damage
 * states (cracks, soot, smoke, fire with flickering light), the collapse
 * of destroyed buildings with their lingering rubble, and hammer dust
 * from builders, snow on roofs in winter (M37), team flags flying in
 * the wind, scaffolding over rising buildings and forge sparks (M41). Runs after RenderSystem so it can pose the building
 * sprites it positioned this frame.
 */
export class BuildingFxSystem {
  private readonly fx: BuildingEmitters;
  private readonly fires: BuildingFires;
  private readonly collapses: Collapses;
  private readonly hammer: HammerDust;
  private readonly snow: BuildingSnow;
  private readonly flags: BuildingFlags;
  private readonly scaffold: BuildingScaffold;
  private readonly sparks: ForgeSparks;
  private devOn = true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
  ) {
    this.fx = new BuildingEmitters(scene);
    this.fires = new BuildingFires(scene, world, this.fx);
    this.collapses = new Collapses(scene, world, this.fx, this.fires);
    this.hammer = new HammerDust(scene, world, this.fx);
    this.snow = new BuildingSnow(scene, world);
    this.flags = new BuildingFlags(scene, world);
    this.scaffold = new BuildingScaffold(scene, world);
    this.sparks = new ForgeSparks(scene, world);
  }

  /** The season's snow amount on roofs, 0..1 (SeasonDirector onSnow). */
  setSnow(amount: number): void {
    this.snow.sync(amount);
  }

  setFogContext(fog: FogOfWarData): void {
    this.collapses.setFogContext(fog);
  }

  /** Dev only (perf baseline): false shows no scaffold, ghost or spark and holds every flag still. */
  setDevEnabled(on: boolean): void {
    this.devOn = on;
    this.flags.setDevWaving(on);
    this.scaffold.setDevEnabled(on);
    this.sparks.setDevEnabled(on);
  }

  /** What the M41 building life shows (dev). */
  stats(): BuildingLifeStats {
    const flags = this.flags.stats();
    return {
      ...this.scaffold.stats(),
      scaffoldTextures: scaffoldOverlayCount(),
      flagsShown: flags.shown,
      flagsWaving: flags.waving,
      sparks: this.sparks.count(),
      on: this.devOn,
    };
  }

  /** `realDeltaMs` drives the flag clock (the cloths fly in real time, like the sway). */
  update(deltaMs: number, realDeltaMs: number): void {
    tickFlagClock(this.scene, realDeltaMs);
    const now = this.scene.time.now;
    this.fires.update(this.world, now);
    this.snow.update(this.world);
    this.collapses.update(now, deltaMs);
    this.hammer.update(this.world, now);
    this.flags.update(this.world);
    this.scaffold.update(this.world, now);
    this.sparks.update(now);
  }

  destroy(): void {
    this.sparks.destroy();
    this.scaffold.destroy();
    this.flags.destroy();
    this.snow.destroy();
    this.hammer.destroy();
    this.collapses.destroy();
    this.fires.destroy();
    this.fx.destroy();
  }
}

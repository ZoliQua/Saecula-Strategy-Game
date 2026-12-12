import type Phaser from 'phaser';
import { BUILDING_SPECS, createBuilding } from '../../ecs/archetypes/building';
import { evictUnitsFrom } from '../../ecs/evict';
import type { Entity } from '../../ecs/components';
import { clearUnitOrders } from '../../ecs/orders';
import { BUILD_QUEUE } from '../../config/constants';
import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import type { EcsWorld } from '../../ecs/world';
import { ART_SCALE, BUILDING_BOTTOM_PAD } from '../../iso/art/canvas';
import type { TileCoord } from '../../iso/coordinates';
import { tileToScreen } from '../../iso/coordinates';
import { buildingTexture } from '../../iso/buildingTextures';
import { buildBlocker, countPlayerBuildings } from '../../game/buildRules';
import type { MapData } from '../../map/MapData';
import type { AgeId, BuildingType, CivId } from '../../types';
import { uiStore } from '../../ui/store';
import { WallLinePlacement } from './WallLinePlacement';
import { isShoreSite } from '../../game/shore';
import { isBuilder } from '../../ecs/workers';
import { showHudNotice } from '../../ui/HUD';
import { hu } from '../../i18n/hu';

/** Appends a site to a building villager's queue (M28), up to `BUILD_QUEUE.max`; a full queue leaves it out. */
export function queueSite(world: EcsWorld, villager: Entity, siteId: number): boolean {
  if (villager.buildCommand?.targetId === siteId) return false;
  const queue = villager.buildQueue;
  if (!queue) {
    world.addComponent(villager, 'buildQueue', [siteId]);
    return true;
  }
  if (queue.length >= BUILD_QUEUE.max || queue.includes(siteId)) return false;
  queue.push(siteId);
  return true;
}

/**
 * True when a Shift placement (M28) would find no builder: there are selected
 * own builders and every one is busy with a full build queue.
 */
export function buildQueuesFull(selected: readonly Entity[], playerId: number): boolean {
  const builders = selected.filter((v) => isBuilder(v) && v.owner?.playerId === playerId);
  return builders.length > 0 && builders.every((v) => v.buildCommand !== undefined && (v.buildQueue?.length ?? 0) >= BUILD_QUEUE.max);
}

/** Building placement: translucent ghost under the cursor and site creation. */
export class BuildPlacement {
  private ghost: Phaser.GameObjects.Image | null = null;
  private readonly walls: WallLinePlacement;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
    private readonly mapData: MapData,
    private readonly selection: SelectionSystem,
    private readonly getHoverTile: () => TileCoord | null,
    private readonly getAge: () => AgeId,
    private readonly playerId: number,
    private readonly civ: CivId,
    private readonly getHpMultiplier: () => number = () => 1,
  ) {
    this.walls = new WallLinePlacement(scene, world, mapData, selection, playerId, getAge, civ, getHpMultiplier);
  }

  /** Walls are laid by dragging a line instead of a single click. */
  isLineType(type: BuildingType | null): boolean {
    return type === 'wall';
  }

  beginWallLine(tile: TileCoord): void {
    if (this.canBuildType('wall')) this.walls.begin(tile);
  }

  isDraggingWallLine(): boolean {
    return this.walls.isDragging();
  }

  /** Releases the drag: builds the line; the wall tool stays active for more. */
  commitWallLine(hover: TileCoord | null): number {
    return this.walls.commit(hover);
  }

  cancelWallLine(): void {
    this.walls.cancel();
  }

  /** Age gate and per-player limits; the UI greys these out but this is the rule. */
  canBuildType(type: BuildingType): boolean {
    const existing = countPlayerBuildings(this.world.entities, this.playerId, type);
    return buildBlocker(type, this.getAge(), existing) === null;
  }

  /** Free grass under the whole footprint; a dock (M14) also needs open water along a side. */
  canPlaceBuilding(origin: TileCoord, w: number, h: number, type?: BuildingType): boolean {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!this.mapData.isBuildable(origin.tx + dx, origin.ty + dy)) {
          return false;
        }
      }
    }
    return type !== 'dock' || isShoreSite(this.mapData, origin, w, h);
  }

  /**
   * Lays a site and sends the selected own villagers to it. With `queue`
   * (a Shift placement, M28) the build tool stays active, and a villager
   * already building queues the site after its current one instead of
   * dropping it. Returns whether a site was laid.
   */
  tryPlaceBuilding(origin: TileCoord, type: BuildingType, queue = false): boolean {
    const spec = BUILDING_SPECS[type];
    if (!this.canBuildType(type)) return false;
    if (!this.canPlaceBuilding(origin, spec.width, spec.height, type)) return false;
    const state = uiStore.getState();
    if (
      state.resources.food < spec.cost.food ||
      state.resources.wood < spec.cost.wood ||
      state.resources.gold < spec.cost.gold
    ) {
      return false;
    }
    // Never charge for a site nobody would build.
    if (queue && buildQueuesFull(this.selection.getAllSelected(), this.playerId)) {
      showHudNotice(hu.hud.buildQueueFull);
      return false;
    }
    state.setResources({
      food: state.resources.food - spec.cost.food,
      wood: state.resources.wood - spec.cost.wood,
      gold: state.resources.gold - spec.cost.gold,
    });
    const site = createBuilding(this.world, {
      type,
      origin,
      playerId: this.playerId,
      mapData: this.mapData,
      underConstruction: true,
      hpMultiplier: this.getHpMultiplier(),
    });
    evictUnitsFrom(this.world, this.mapData, origin, { width: spec.width, height: spec.height });
    // Every selected own villager drops its work and builds the new site; on a Shift placement one already building queues it.
    for (const v of this.selection.getAllSelected()) {
      if (!isBuilder(v) || v.owner?.playerId !== this.playerId || site.id === undefined) continue;
      if (queue && v.buildCommand) {
        queueSite(this.world, v, site.id);
        continue;
      }
      clearUnitOrders(this.world, v);
      this.world.addComponent(v, 'buildCommand', { targetId: site.id });
    }
    if (!queue) state.setPlacementBuilding(null);
    return true;
  }

  updateGhost(): void {
    const placement = uiStore.getState().placementBuilding;
    const hover = this.getHoverTile();
    if (placement !== 'wall') this.walls.cancel();
    if (!placement || !hover) {
      this.ghost?.setVisible(false);
      if (placement === 'wall') this.walls.updateGhosts(null);
      return;
    }
    if (placement === 'wall') {
      this.ghost?.setVisible(false);
      this.walls.updateGhosts(hover);
      return;
    }
    const spec = BUILDING_SPECS[placement];
    // The ghost previews the building in the player's current age style.
    const key = buildingTexture(this.scene, placement, this.getAge(), this.playerId, this.civ);
    if (!this.ghost) {
      this.ghost = this.scene.add.image(0, 0, key);
      this.ghost.setAlpha(0.6).setScale(1 / ART_SCALE);
    }
    if (this.ghost.texture.key !== key) {
      this.ghost.setTexture(key);
    }
    const bottom = {
      tx: hover.tx + spec.width - 1,
      ty: hover.ty + spec.height - 1,
    };
    const { sx, sy } = tileToScreen(bottom);
    this.ghost.setPosition(sx, sy + 16);
    this.ghost.setOrigin(0.5, 1 - BUILDING_BOTTOM_PAD / this.ghost.height);
    const valid = this.canBuildType(placement) && this.canPlaceBuilding(hover, spec.width, spec.height, placement);
    this.ghost.setTint(valid ? 0xbfffd0 : 0xff6666);
    this.ghost.setDepth(bottom.tx + bottom.ty + 0.25);
    this.ghost.setVisible(true);
  }
}

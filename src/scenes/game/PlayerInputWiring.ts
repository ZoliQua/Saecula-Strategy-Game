import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import type { EcsWorld } from '../../ecs/world';
import type { FogOfWarData } from '../../map/FogOfWarData';
import type { MapData } from '../../map/MapData';
import type { TileMap } from '../../map/TileMap';
import type { AgeId, CivId } from '../../types';
import type { TreatyGate } from '../../game/treaty';
import type { TeamLookup } from '../../game/diplomacy';
import { BuildPlacement } from './BuildPlacement';
import { wireBuildingDeletion } from './BuildingDeletion';
import { wireCursor } from './CursorWiring';
import { fogCanSee, OrderIssuer } from './OrderIssuer';
import { PointerInput } from './PointerInput';
import { AttackMoveArm, wireOrderKeys } from './orderKeys';

export interface PlayerInputDeps {
  readonly world: EcsWorld;
  readonly mapData: MapData;
  readonly tileMap: TileMap;
  readonly selection: SelectionSystem;
  /** The human's fog: fogged enemies are no command target (nor cursor). */
  readonly fog: FogOfWarData;
  readonly humanId: number;
  /** Teams (M16): an ally is no command target (nor cursor). */
  readonly teams: TeamLookup;
  /** The treaty (M16): an attack on another team becomes a move with a notice (and no sword cursor). Absent: none. */
  readonly treaty?: TreatyGate;
  /** Whether a player is defeated (M17): a defeated ally's market is no trade partner (order nor cursor). */
  readonly isDefeated?: (playerId: number) => boolean;
  readonly civ: CivId;
  readonly age: () => AgeId;
  /** Max-HP multiplier for the human's new buildings (civ bonus). */
  readonly buildingHp: () => number;
  /** An Esc with nothing to cancel (it opens the pause). */
  readonly onIdleEscape: () => void;
}

/**
 * The human's input for a match: orders, building placement, the pointer
 * (selection, commands by right button or the command gesture), the
 * contextual cursor and building deletion (its key through onKeyAction).
 * Everything unwires on scene shutdown. Returns the placement, whose
 * ghost the scene updates each frame.
 */
export function wirePlayerInput(scene: Phaser.Scene, d: PlayerInputDeps): BuildPlacement {
  const canSee = fogCanSee(d.fog, d.humanId);
  const orders = new OrderIssuer(d.world, d.selection, undefined, { humanId: d.humanId, canSee, map: d.mapData, teams: d.teams, ...(d.treaty && { treaty: d.treaty }), ...(d.isDefeated && { isDefeated: d.isDefeated }) });
  // The placement ghost and the cursor read the hover tile from the pointer handler.
  let pointer: PointerInput | null = null;
  const hoverTile = () => pointer?.getHoverTile() ?? null;
  const placement = new BuildPlacement(scene, d.world, d.mapData, d.selection, hoverTile, d.age, d.humanId, d.civ, d.buildingHp);
  // The attack-move key arms the next map click (M26); the stop key halts the selection.
  const arm = new AttackMoveArm();
  wireOrderKeys(scene, { world: d.world, selection: d.selection, humanId: d.humanId, arm, sounds: audio() });
  pointer = new PointerInput(scene, d.tileMap, d.selection, placement, orders, d.onIdleEscape, undefined, d.humanId, arm);
  pointer.register();
  const registered = pointer;
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => registered.unregister());
  wireCursor(scene, d.world, d.mapData, d.selection, hoverTile, d.humanId, canSee, d.teams, d.treaty, d.isDefeated, () => arm.armed);
  wireBuildingDeletion(scene, d.world, d.humanId);
  return placement;
}

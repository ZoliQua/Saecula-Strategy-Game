import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import type { EcsWorld } from '../../ecs/world';
import { hu } from '../../i18n/hu';
import type { TileCoord } from '../../iso/coordinates';
import { villagerActivity } from '../../stats/villagerActivity';
import { showHudNotice } from '../../ui/HUD';
import type { CameraController } from '../systems/CameraController';
import { onKeyAction, type KeyActionHost, type KeyActionOptions } from './KeyActions';

/** An idle villager the key can jump to: its id and tile. */
export interface IdleVillagerTarget {
  readonly id: number;
  readonly tile: TileCoord;
}

/**
 * `playerId`'s idle villager after `lastId` in id order, wrapping to the
 * first (null: none idle). "Idle" is the villager panel's (villagerActivity).
 */
export function nextIdleVillager(world: EcsWorld, playerId: number, lastId: number | null): IdleVillagerTarget | null {
  const idle = villagerActivity(world, playerId).idle;
  const id = idle.find((i) => lastId !== null && i > lastId) ?? idle[0];
  if (id === undefined) return null;
  const v = world.entities.find((e) => e.id === id);
  return v?.position ? { id, tile: { tx: v.position.tx, ty: v.position.ty } } : null;
}

export interface IdleVillagerDeps {
  readonly world: EcsWorld;
  readonly selection: Pick<SelectionSystem, 'selectIds'>;
  readonly camera: Pick<CameraController, 'centerOnTile'>;
  readonly humanId: number;
  /** A notice on the HUD (default showHudNotice). */
  readonly notice?: (message: string) => void;
  /** A villager was selected (the select sound). */
  readonly onSelect?: () => void;
}

/**
 * The `idleVillager` key (M25): each press selects the human's next idle
 * villager (by id, wrapping) and centres the camera on it; with none idle,
 * a notice. Repeats are ignored. Unwired on scene shutdown or by the
 * returned function.
 */
export function wireIdleVillager(scene: KeyActionHost, d: IdleVillagerDeps, options: KeyActionOptions = {}): () => void {
  const notice = d.notice ?? ((m: string) => showHudNotice(m));
  let lastId: number | null = null;
  return onKeyAction(
    scene,
    'idleVillager',
    (e) => {
      if (e.repeat) return;
      const next = nextIdleVillager(d.world, d.humanId, lastId);
      if (!next) {
        notice(hu.hud.noIdleVillager);
        return;
      }
      lastId = next.id;
      if (d.selection.selectIds([next.id]) > 0) d.onSelect?.();
      d.camera.centerOnTile(next.tile);
    },
    options,
  );
}

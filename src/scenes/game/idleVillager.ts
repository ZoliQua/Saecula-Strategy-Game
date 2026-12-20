import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import type { EcsWorld } from '../../ecs/world';
import { isFighter, isIdle } from '../../game/engage';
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

/**
 * `playerId`'s idle fighter (M35: isFighter and isIdle, ships too) after
 * `lastId` in id order, wrapping to the first (null: none idle).
 */
export function nextIdleFighter(world: EcsWorld, playerId: number, lastId: number | null): IdleVillagerTarget | null {
  const idle = world
    .with('unit', 'owner', 'position')
    .entities.filter((e) => e.owner.playerId === playerId && e.id !== undefined && isFighter(e) && isIdle(e))
    .sort((a, b) => a.id! - b.id!);
  const next = idle.find((e) => lastId !== null && e.id! > lastId) ?? idle[0];
  return next ? { id: next.id!, tile: { tx: next.position.tx, ty: next.position.ty } } : null;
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
 * a notice. With Shift (M35) the same for idle fighters, with its own
 * place in the round. Repeats are ignored. Unwired on scene shutdown or by the
 * returned function.
 */
export function wireIdleVillager(scene: KeyActionHost, d: IdleVillagerDeps, options: KeyActionOptions = {}): () => void {
  const notice = d.notice ?? ((m: string) => showHudNotice(m));
  let lastVillager: number | null = null;
  let lastFighter: number | null = null;
  return onKeyAction(
    scene,
    'idleVillager',
    (e) => {
      if (e.repeat) return;
      const fighters = e.shiftKey;
      const next = fighters
        ? nextIdleFighter(d.world, d.humanId, lastFighter)
        : nextIdleVillager(d.world, d.humanId, lastVillager);
      if (!next) {
        notice(fighters ? hu.hud.noIdleFighter : hu.hud.noIdleVillager);
        return;
      }
      if (fighters) lastFighter = next.id;
      else lastVillager = next.id;
      if (d.selection.selectIds([next.id]) > 0) d.onSelect?.();
      d.camera.centerOnTile(next.tile);
    },
    options,
  );
}

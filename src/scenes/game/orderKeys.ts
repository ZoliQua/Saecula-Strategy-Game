import type { AudioSink } from '../../audio/AudioManager';
import type { Entity } from '../../ecs/components';
import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import { clearUnitOrders } from '../../ecs/orders';
import type { EcsWorld } from '../../ecs/world';
import { isFighter } from '../../game/engage';
import { hu } from '../../i18n/hu';
import { showHudNotice } from '../../ui/HUD';
import { onKeyAction, type KeyActionHost, type KeyActionOptions } from './KeyActions';

/**
 * The armed attack-move (M26): UI state between the key and the next
 * click on the map (PointerInput reads it, the cursor shows a sword). Never saved.
 */
export class AttackMoveArm {
  private on = false;

  get armed(): boolean {
    return this.on;
  }

  arm(): void {
    this.on = true;
  }

  disarm(): void {
    this.on = false;
  }
}

/** The human's own living units among `selected`. */
function ownUnits(selected: readonly Entity[], humanId: number): Entity[] {
  return selected.filter((e) => e.unit !== undefined && e.owner?.playerId === humanId && !e.dying);
}

/** Whether `humanId` has an own fighter among `selected` (M26: what an attack-move needs). */
export function hasOwnFighter(selected: readonly Entity[], humanId: number): boolean {
  return ownUnits(selected, humanId).some(isFighter);
}

/**
 * The stop command (M26): `humanId`'s selected units drop every order
 * (waypoints and attack-move too) and stand on their tile. Returns how many stopped.
 */
export function stopUnits(world: EcsWorld, selected: readonly Entity[], humanId: number): number {
  const units = ownUnits(selected, humanId);
  for (const e of units) {
    clearUnitOrders(world, e);
    if (e.movable) {
      e.movable.path = [];
      e.movable.progress = 0;
    }
  }
  return units.length;
}

export interface OrderKeyDeps {
  readonly world: EcsWorld;
  readonly selection: Pick<SelectionSystem, 'getAllSelected'>;
  readonly humanId: number;
  readonly arm: AttackMoveArm;
  /** A notice on the HUD (default showHudNotice). */
  readonly notice?: (message: string) => void;
  readonly sounds?: Pick<AudioSink, 'playSFX'>;
}

/**
 * The `attackMove` and `stop` keys (M26). Attack-move arms only with an
 * own fighter selected (a notice says what the next click does); stop halts
 * the selected own units. Repeats are ignored. Unwired on scene shutdown, or
 * by the returned function.
 */
export function wireOrderKeys(scene: KeyActionHost, d: OrderKeyDeps, options: KeyActionOptions = {}): () => void {
  const notice = d.notice ?? ((m: string) => showHudNotice(m));
  const offArm = onKeyAction(
    scene,
    'attackMove',
    (e) => {
      if (e.repeat) return;
      if (!hasOwnFighter(d.selection.getAllSelected(), d.humanId)) return;
      d.arm.arm();
      notice(hu.hud.attackMoveArmed);
    },
    options,
  );
  const offStop = onKeyAction(
    scene,
    'stop',
    (e) => {
      if (e.repeat) return;
      d.arm.disarm();
      if (stopUnits(d.world, d.selection.getAllSelected(), d.humanId) > 0) d.sounds?.playSFX('unit_move');
    },
    options,
  );
  return () => {
    offArm();
    offStop();
  };
}

import type { Stance } from '../game/engage';
import type { VillagerActivity } from '../stats/villagerActivity';
import type { MarketResource } from '../game/market';
import type { TechId, UnitType } from '../types';

/**
 * Thin event bus between HUDScene (clicks) and GameScene (ECS). The
 * two scenes can't import each other directly, and keeping these
 * commands out of the Zustand store avoids polluting UI state with
 * imperative intents.
 */
export type GameCommand =
  /** `count` (M32): Shift-batch training; one when absent. */
  | { type: 'queue-unit'; trainerId: number; unitType: UnitType; count?: number }
  | { type: 'cancel-queue'; trainerId: number; index: number }
  /** M32: Shift + click on the queue cancels all of it. */
  | { type: 'cancel-queue-all'; trainerId: number }
  | { type: 'research'; buildingId: number; techId: TechId }
  | { type: 'cancel-research'; buildingId: number }
  /** The delete button was armed showing `refundPct`; the game lowers the lock to the live rule if it must. */
  | { type: 'arm-delete'; buildingId: number; refundPct: number }
  /** The armed delete confirmed: pays the percentage locked at arm time. */
  | { type: 'delete-building'; buildingId: number; refundPct: number }
  /** The camera to the human's next town centre (the Haza button). */
  | { type: 'camera-home' }
  /** One wheel notch of zoom around the screen centre (the minimap's ± buttons): 1 in, -1 out. */
  | { type: 'camera-zoom'; dir: 1 | -1 }
  /** Select exactly the human's villagers doing `activity` (a side panel row). */
  | { type: 'select-villagers'; activity: VillagerActivity }
  /** Put a transport's cargo ashore where it is (M14). */
  | { type: 'unload-transport'; unitId: number }
  /** The town bell of the human's town centre (M36): ring it, or sound the all-clear. */
  | { type: 'ring-bell' | 'all-clear'; buildingId: number }
  /** Set the stance of the human's selected own fighters (M27). */
  | { type: 'set-stance'; stance: Stance }
  /** M31: the HUD speed chip or the `speed` key: the next match speed. */
  | { type: 'cycle-speed' }
  /** Buy or sell one lot of food or wood at the human's market (M17). */
  | { type: 'market-buy' | 'market-sell'; marketId: number; resource: MarketResource };

type Listener = (cmd: GameCommand) => void;

const listeners = new Set<Listener>();

export function dispatchCommand(cmd: GameCommand): void {
  for (const l of listeners) l(cmd);
}

export function onCommand(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

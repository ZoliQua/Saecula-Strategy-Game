import type { QueueUnitResult, QueueUnitsResult } from '../../ecs/queueUnit';
import { hu } from '../../i18n/hu';
import type { ToastTone } from '../../ui/HUD';

/** The reason a training order was refused, in the player's words; null for one the panel never sends. */
function refusalText(reason: QueueUnitResult['reason']): string | null {
  switch (reason) {
    case 'queue-full':
      return hu.hud.queueFull;
    case 'insufficient-resources':
      return hu.hud.notEnoughResources;
    case 'pop-cap':
      return hu.hud.populationFull;
    case 'researching':
      return hu.hud.researchBusy;
    default:
      return null;
  }
}

/**
 * The toast after a training order (M34): for a single order only a refusal
 * the panel can't foresee (every selected trainer busy or full); for a batch,
 * `batchNotice`.
 */
export function trainNotice(requested: number, result: QueueUnitsResult): { message: string; tone: ToastTone } | null {
  // A single order the panel could not foresee (M34): every trainer busy or full.
  if (requested <= 1) {
    if (result.queued > 0 || (result.reason !== 'queue-full' && result.reason !== 'researching')) return null;
    const why = refusalText(result.reason);
    return why === null ? null : { message: why, tone: 'error' };
  }
  return batchNotice(requested, result);
}

/**
 * The toast after a Shift-batch training order (M32): none when all
 * `requested` were queued (or for a single order, whose refusals the panel
 * already shows), the refusal when none was, and how many and why when it
 * stopped part-way.
 */
export function batchNotice(requested: number, result: QueueUnitsResult): { message: string; tone: ToastTone } | null {
  if (requested <= 1 || result.queued >= requested) return null;
  const why = refusalText(result.reason);
  if (why === null) return null;
  if (result.queued === 0) return { message: why, tone: 'error' };
  return { message: hu.hud.batchPartial(result.queued, why), tone: 'alert' };
}

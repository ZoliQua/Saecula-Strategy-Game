import { uiStore } from '../ui/store';
import { isUnitAvailable } from '../game/availability';
import { canCivTrain } from '../game/civUnits';
import type { AgeId, CivId, Population, UnitType } from '../types';
import type { Entity } from './components';
import { UNIT_SPECS } from './archetypes/unit';
import { uiWallet, type Wallet } from './research';

export interface QueueUnitResult {
  readonly ok: boolean;
  readonly reason?:
    | 'missing-queue'
    | 'wrong-trainer'
    | 'civ-locked'
    | 'researching'
    | 'age-locked'
    | 'queue-full'
    | 'insufficient-resources'
    | 'pop-cap';
}

/** Whose stockpile pays for the unit and whose population it counts against. */
export interface TrainAccount {
  readonly wallet: Wallet;
  /** Current population (queued units included where the caller tracks them) and cap. */
  population(): Population;
}

/** The human player's account: stockpile and population live in the UI store. */
export function uiTrainAccount(): TrainAccount {
  return { wallet: uiWallet(), population: () => uiStore.getState().population };
}

/**
 * Attempts to enqueue a training order on `trainer` for one unit of
 * `type`. Deducts resources on success and returns an error code
 * otherwise so the UI can show why the click was rejected. The rules
 * are enforced here for the human and the AI alike: the building must
 * be one of the unit's trainers, not researching or collapsing, and the
 * unit must be in the owner's civ roster and unlocked at the owner's age.
 */
export function queueUnit(
  trainer: Entity,
  type: UnitType,
  owner: { readonly age: AgeId; readonly civ: CivId },
  account: TrainAccount = uiTrainAccount(),
): QueueUnitResult {
  const spec = UNIT_SPECS[type];
  // A collapsing building has lost its queue for good (TrainingSystem skips it).
  if (!trainer.trainingQueue || trainer.dying) return { ok: false, reason: 'missing-queue' };
  if (!trainer.building || !spec.trainers.includes(trainer.building.type)) {
    return { ok: false, reason: 'wrong-trainer' };
  }
  if (!canCivTrain(owner.civ, type)) return { ok: false, reason: 'civ-locked' };
  if (trainer.research) return { ok: false, reason: 'researching' };
  if (!isUnitAvailable(type, owner.age)) return { ok: false, reason: 'age-locked' };
  if (trainer.trainingQueue.entries.length >= trainer.trainingQueue.maxQueue) {
    return { ok: false, reason: 'queue-full' };
  }
  const pop = account.population();
  if (pop.current + spec.populationCost > pop.cap) {
    return { ok: false, reason: 'pop-cap' };
  }
  const have = account.wallet.get();
  if (have.food < spec.cost.food || have.wood < spec.cost.wood || have.gold < spec.cost.gold) {
    return { ok: false, reason: 'insufficient-resources' };
  }
  account.wallet.set({
    food: have.food - spec.cost.food,
    wood: have.wood - spec.cost.wood,
    gold: have.gold - spec.cost.gold,
  });
  trainer.trainingQueue.entries.push({
    unitType: type,
    elapsed: 0,
    totalTime: spec.trainTime,
  });
  return { ok: true };
}

/**
 * Removes training entry `index` from `trainer` and returns the unit's
 * full cost to `wallet` (it was paid up front by queueUnit). False when
 * there is no such entry.
 */
export function cancelQueuedUnit(trainer: Pick<Entity, 'trainingQueue'>, index: number, wallet: Wallet): boolean {
  const entries = trainer.trainingQueue?.entries;
  const entry = entries?.[index];
  if (!entries || !entry) return false;
  entries.splice(index, 1);
  const cost = UNIT_SPECS[entry.unitType].cost;
  const have = wallet.get();
  wallet.set({ food: have.food + cost.food, wood: have.wood + cost.wood, gold: have.gold + cost.gold });
  return true;
}

/** What a batch of training orders came to (M32). */
export interface QueueUnitsResult {
  /** Units queued (0…count). */
  readonly queued: number;
  /** Why it stopped short of `count`, if it did. */
  readonly reason?: QueueUnitResult['reason'];
}

/**
 * Queues up to `count` units of `type` one by one, exactly as `count`
 * single orders would (M32): the first refusal (full queue, stock,
 * population…) stops it, and what was queued before stays.
 */
export function queueUnits(
  trainer: Entity,
  type: UnitType,
  owner: { readonly age: AgeId; readonly civ: CivId },
  count: number,
  account: TrainAccount = uiTrainAccount(),
): QueueUnitsResult {
  let queued = 0;
  while (queued < count) {
    const r = queueUnit(trainer, type, owner, account);
    if (!r.ok) return { queued, reason: r.reason };
    queued++;
  }
  return { queued };
}

/**
 * The trainers a training order from `primary` may spread over (M34): every
 * selected building owned by `playerId` of `primary`'s type that is complete,
 * has a queue and is not collapsing, in selection order. `primary` alone when
 * it is not among them (an order from a stale panel).
 */
export function spreadTrainers(selected: readonly Entity[], primary: Entity, playerId: number): Entity[] {
  const type = primary.building?.type;
  const out = selected.filter(
    (e) =>
      e.building?.type === type &&
      e.owner?.playerId === playerId &&
      !e.underConstruction &&
      !e.dying &&
      e.trainingQueue !== undefined,
  );
  return out.includes(primary) ? out : [primary];
}

/** Refusals that close one trainer but leave the others open (M34). */
const TRAINER_CLOSED: ReadonlySet<QueueUnitResult['reason']> = new Set([
  'queue-full',
  'researching',
  'missing-queue',
  'wrong-trainer',
]);

/**
 * Queues up to `count` units of `type` one by one, each into the open trainer
 * with the shortest queue (ties: the earlier in `trainers`) (M34). A full or
 * researching trainer drops out; a refusal of the order itself (stock,
 * population, age, civ) stops it. With one trainer it is `queueUnits`.
 */
export function spreadTraining(
  trainers: readonly Entity[],
  type: UnitType,
  owner: { readonly age: AgeId; readonly civ: CivId },
  count: number,
  account: TrainAccount = uiTrainAccount(),
): QueueUnitsResult {
  const open = [...trainers];
  let queued = 0;
  let closed: QueueUnitResult['reason'];
  while (queued < count) {
    let best: Entity | undefined;
    for (const t of open) {
      if (!best || (t.trainingQueue?.entries.length ?? 0) < (best.trainingQueue?.entries.length ?? 0)) best = t;
    }
    if (!best) return { queued, reason: closed };
    const r = queueUnit(best, type, owner, account);
    if (r.ok) queued++;
    else if (TRAINER_CLOSED.has(r.reason)) {
      closed = r.reason;
      open.splice(open.indexOf(best), 1);
    } else return { queued, reason: r.reason };
  }
  return { queued };
}

/** Cancels a building's whole training queue, refunding every entry (M32). Returns the number cancelled. */
export function cancelAllQueued(trainer: Pick<Entity, 'trainingQueue'>, wallet: Wallet): number {
  let n = 0;
  while (cancelQueuedUnit(trainer, (trainer.trainingQueue?.entries.length ?? 0) - 1, wallet)) n++;
  return n;
}

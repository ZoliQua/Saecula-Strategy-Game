import type { PlayerManager } from '../../game/PlayerManager';
import type { AgeId, CivId } from '../../types';

/** Civs of the players still in the game. */
export function activeCivs(players: PlayerManager): Set<CivId> {
  return new Set(players.all().filter((p) => !p.defeated).map((p) => p.civ));
}

/** Ages each civ's active players are in. */
export function civAges(players: PlayerManager): Map<CivId, Set<AgeId>> {
  const out = new Map<CivId, Set<AgeId>>();
  for (const p of players.all()) {
    if (p.defeated) continue;
    out.set(p.civ, (out.get(p.civ) ?? new Set<AgeId>()).add(p.age));
  }
  return out;
}

/** Lowest of `ages`, or undefined when empty. */
export function minAge(ages: readonly AgeId[]): AgeId | undefined {
  return ages.length === 0 ? undefined : (Math.min(...ages) as AgeId);
}

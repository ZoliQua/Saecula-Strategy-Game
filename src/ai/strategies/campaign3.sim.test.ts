import { describe, expect, it } from 'vitest';
import { ObjectiveTracker } from '../../campaign/ObjectiveTracker';
import { MISSIONS, missionSetup, type ScenarioId } from '../../campaign/missions';
import { VictoryChecker } from '../../game/VictoryChecker';
import { createRng } from '../../map/random';
import type { AIStrategy } from '../AIPlayer';
import { createHeadlessMatch, type HeadlessMatch } from '../testing/headlessMatch';
import { HardStrategy } from './HardStrategy';
import { MediumStrategy } from './MediumStrategy';

const MIN = 60_000;
const SIM_TIMEOUT_MS = 400_000;
const SIZE = { small: 64, medium: 96, large: 128 } as const;

function missionMatch(id: ScenarioId, human: AIStrategy, ai: (id: number) => AIStrategy): HeadlessMatch {
  const s = missionSetup(id);
  return createHeadlessMatch({ mission: id, seed: s.seed, size: SIZE[s.mapSize], aiCount: s.aiCount, strategy: ai, difficulty: () => s.difficulty, humanStrategy: human });
}

/** Runs `id` until its objectives are done or the human falls; returns the tracker and the minute each objective latched. */
function runObjectives(match: HeadlessMatch, id: ScenarioId, minutes: number): { tracker: ObjectiveTracker; at: Map<number, number> } {
  const tracker = new ObjectiveTracker(MISSIONS[id].objectives);
  const at = new Map<number, number>();
  match.run(minutes * MIN, 100, (t) => {
    if (Math.round(t) % 1000 !== 0) return;
    const h = match.players.human()!;
    const st = match.stats.of(h.id);
    tracker.update({ entities: match.world.entities, humanId: h.id, humanAge: h.age, humanDefeated: h.defeated, timeMs: t, gatheredBy: { ...st.gatheredBy }, repairsDone: st.repairsDone, builtBy: { ...st.builtBy } });
    for (const i of tracker.done) if (!at.has(i)) at.set(i, t / MIN);
    return tracker.complete() || h.defeated;
  });
  return { tracker, at };
}

/*
 * M24: the chapter-3 missions with an AI in the human slot. Seen when written:
 * salt_mine done at 12.3 (age 2), 19.3 (1500 gold) and 28.1 min (the salt
 * mine). In janissaries and winged_hussars the AI in the human slot spends its
 * whole start stock on its own army in the first minute and loses its
 * villagers to the two enemies' raids, so it never builds the Hamam (its wood
 * runs out) and never keeps 8 hussars alive at once: there the sims check what
 * an AI shows — a Medium player stands 40 minutes and reaches age 3, a Hard
 * player holds 20 minutes — and campaign3.test.ts checks that the start stock
 * pays for the Hamam and 6 janissaries, and for 8 winged hussars.
 */
describe('campaign chapter 3 (M24)', () => {
  it(
    'salt mine: a Medium Polish player reaches age 2, builds the Wieliczka salt mine and gathers 1500 gold',
    () => {
      const match = missionMatch('salt_mine', new MediumStrategy(createRng(11)), (id) => new MediumStrategy(createRng(id * 13)));
      expect(match.players.human()!.civ).toBe('polish');
      const { tracker } = runObjectives(match, 'salt_mine', 40);
      expect(tracker.done.slice().sort()).toEqual([0, 1, 2]);
      expect(new VictoryChecker(match.world, match.players, null, null, tracker).check()).toMatchObject({ kind: 'victory', winnerId: 1 });
    },
    SIM_TIMEOUT_MS,
  );

  it(
    'janissaries: everyone in age 2; a Medium Ottoman player stands 40 minutes against two Medium AIs and reaches age 3',
    () => {
      const match = missionMatch('janissaries', new MediumStrategy(createRng(11)), (id) => new MediumStrategy(createRng(id * 13)));
      expect(match.players.all().every((p) => p.age === 2)).toBe(true);
      expect(match.players.human()!.civ).toBe('ottoman');
      const { tracker } = runObjectives(match, 'janissaries', 40);
      expect(tracker.done).toContain(2);
      expect(match.players.human()!.defeated).toBe(false);
    },
    SIM_TIMEOUT_MS,
  );

  it(
    'winged hussars: everyone in the Enlightenment; a Hard Polish player holds 20 minutes against two Hard Ottoman AIs',
    () => {
      const match = missionMatch('winged_hussars', new HardStrategy(createRng(7)), (id) => new HardStrategy(createRng(id * 13)));
      expect(match.players.all().map((p) => p.age)).toEqual([3, 3, 3]);
      expect(match.players.ais().map((p) => p.civ)).toEqual(['ottoman', 'ottoman']);
      const { tracker } = runObjectives(match, 'winged_hussars', 20);
      expect(match.players.human()!.defeated).toBe(false);
      expect(tracker.done).toContain(0);
    },
    SIM_TIMEOUT_MS,
  );
});

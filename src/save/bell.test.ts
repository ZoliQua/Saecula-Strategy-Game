import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../ai/testing/headlessMatch';
import { ringBell } from '../game/bell';
import { parseSave } from './parse';
import { FIXED_DATE, STEP_MS, savableMatch } from './savedMatch.testkit';

describe('save round trip with the town bell (M36)', () => {
  it('a walking sheltering villager and one inside the town centre survive a save and load', () => {
    const match = savableMatch();
    match.run(1_000, STEP_MS);
    const tc = match.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === 1)!;
    expect(ringBell(match.world, tc, 1).sent).toBeGreaterThan(1);
    const walkers = match.world.entities.filter((e) => e.shelter);
    const inside = walkers[0]!;
    match.world.remove(inside);
    match.world.addComponent(tc, 'cargo', { units: [inside] });
    const s1 = match.snapshot(FIXED_DATE);
    const parsed = parseSave(JSON.stringify(s1));
    if (!parsed.ok) throw new Error(`did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual(s1);
    const restored = resumeHeadlessMatch(parsed.save);
    const rtc = restored.world.entities.find((e) => e.id === tc.id)!;
    expect(rtc.cargo?.units.map((u) => u.id)).toEqual([inside.id]);
    expect(rtc.cargo?.units[0]?.shelter?.buildingId).toBe(tc.id);
    expect(restored.world.entities.filter((e) => e.shelter).map((e) => e.id)).toEqual(walkers.slice(1).map((e) => e.id));
    expect(restored.snapshot(FIXED_DATE)).toEqual(s1);
  });

  it('a malformed shelter is a corrupt save', () => {
    const match = savableMatch();
    const v = match.world.entities.find((e) => e.unit?.unitType === 'villager')!;
    const s = match.snapshot(FIXED_DATE);
    const e = s.entities.find((x) => x.id === v.id)!;
    (e.components as Record<string, unknown>).shelter = { buildingId: 3, resume: { kind: 'fish' } };
    expect(parseSave(JSON.stringify(s)).ok).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../ai/testing/headlessMatch';
import { parseSave } from './parse';
import { SCHEMA_VERSION } from './schema';
import { FIXED_DATE, STEP_MS, savableMatch } from './savedMatch.testkit';

describe('save round trip with a rally point (M25)', () => {
  it("a trainer's rally point survives a save and load", () => {
    const match = savableMatch();
    match.run(1_000, STEP_MS);
    const tc = match.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === 1)!;
    match.world.addComponent(tc, 'rallyPoint', { tx: 20, ty: 21 });
    const s1 = match.snapshot(FIXED_DATE);
    expect(s1.schemaVersion).toBe(SCHEMA_VERSION);
    const parsed = parseSave(JSON.stringify(s1));
    if (!parsed.ok) throw new Error(`did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual(s1);
    const restored = resumeHeadlessMatch(parsed.save);
    expect(restored.world.entities.find((e) => e.id === tc.id)?.rallyPoint).toEqual({ tx: 20, ty: 21 });
    expect(restored.snapshot(FIXED_DATE)).toEqual(s1);
  });

  it('a malformed rally point is a corrupt save', () => {
    const match = savableMatch();
    const tc = match.world.entities.find((e) => e.building?.type === 'town_center')!;
    const s = match.snapshot(FIXED_DATE);
    const e = s.entities.find((x) => x.id === tc.id)!;
    (e.components as Record<string, unknown>).rallyPoint = { tx: 3 };
    expect(parseSave(JSON.stringify(s)).ok).toBe(false);
  });
});

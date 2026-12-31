import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v21Save from './fixtures/v21-m36.json';
import { migrate } from './index';
import { v21ToV22 } from './v21ToV22';

/* fixtures/v21-m36.json: a real M36 (schema v21) save (the default save sim after one minute), made before the bump. */

describe('v21 → v22 migration', () => {
  it('adds the summer season to the setup and nothing else', () => {
    const data = { schemaVersion: 21, setup: { mission: 'salt_mine', speed: 1 }, entities: [], gameTimeMs: 5 };
    expect(v21ToV22(data)).toEqual({ ...data, setup: { mission: 'salt_mine', speed: 1, season: 'summer' } });
    expect(data.setup).not.toHaveProperty('season');
    expect(migrate(data, 22)).toEqual({ ok: true, data: { ...data, setup: { ...data.setup, season: 'summer' }, schemaVersion: 22 } });
    expect(SCHEMA_VERSION).toBe(22);
  });

  it('leaves a non-object setup for the schema to reject', () => {
    const data = { schemaVersion: 21, setup: 'x' };
    expect(v21ToV22(data)).toEqual(data);
    expect(parseSave(JSON.stringify(data)).ok).toBe(false);
  });

  it('the v21 fixture migrates to a summer setup and plays on', () => {
    expect(v21Save.schemaVersion).toBe(21);
    expect(v21Save.setup).not.toHaveProperty('season');
    const parsed = parseSave(JSON.stringify(v21Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v21Save, setup: { ...v21Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION });
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    const again = match.snapshot(FIXED_DATE);
    expect(again.setup.season).toBe('summer');
    expect(parseSave(JSON.stringify(again)).ok).toBe(true);
  });

  it('a winter setup round-trips; a malformed season is a corrupt save', () => {
    const winter = { ...v21Save, schemaVersion: SCHEMA_VERSION, setup: { ...v21Save.setup, season: 'winter' } };
    const parsed = parseSave(JSON.stringify(winter));
    if (!parsed.ok) throw new Error(`winter save did not parse: ${parsed.reason}`);
    expect(parsed.save.setup.season).toBe('winter');
    const resumed = resumeHeadlessMatch(parsed.save);
    expect(resumed.snapshot(FIXED_DATE).setup.season).toBe('winter');
    for (const bad of ['monsoon', 3, null]) {
      const broken = { ...winter, setup: { ...winter.setup, season: bad } };
      expect(parseSave(JSON.stringify(broken))).toEqual({ ok: false, reason: 'corrupt' });
    }
    const { season: _s, ...noSeason } = winter.setup;
    expect(parseSave(JSON.stringify({ ...winter, setup: noSeason })).ok).toBe(false);
  });
});

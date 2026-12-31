import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v18Save from './fixtures/v18-m26.json';
import { migrate } from './index';
import { v18ToV19 } from './v18ToV19';

/* fixtures/v18-m26.json: a real M26 (schema v18) save (the default save sim after one minute), made before the bump. */

describe('v18 → v19 migration', () => {
  it('reshapes nothing: only the optional stance and patrol components are new', () => {
    const data = { schemaVersion: 18, setup: { mission: 'salt_mine' }, entities: [], gameTimeMs: 5 };
    expect(v18ToV19(data)).toEqual(data);
    expect(migrate(data, 19)).toEqual({ ok: true, data: { ...data, schemaVersion: 19 } });
  });

  it('the v18 fixture migrates unchanged and plays on', () => {
    expect(v18Save.schemaVersion).toBe(18);
    const parsed = parseSave(JSON.stringify(v18Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v18Save, setup: { ...v18Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION }); // v21 → v22 adds the summer season
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    expect(parseSave(JSON.stringify(match.snapshot(FIXED_DATE))).ok).toBe(true);
  });
});

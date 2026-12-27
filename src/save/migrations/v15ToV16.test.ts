import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v15Save from './fixtures/v15-m21.json';
import { migrate } from './index';
import { v15ToV16 } from './v15ToV16';

/* fixtures/v15-m21.json: a real M21–M23 (schema v15) save (the default save sim after one minute), made before the bump. */

describe('v15 → v16 migration', () => {
  it('reshapes nothing: only the mission enum widened', () => {
    const data = { schemaVersion: 15, setup: { mission: 'kings_head' }, entities: [], gameTimeMs: 5 };
    expect(v15ToV16(data)).toEqual(data);
    expect(migrate(data, 16)).toEqual({ ok: true, data: { ...data, schemaVersion: 16 } });
  });

  it('the v15 fixture migrates unchanged and plays on', () => {
    expect(v15Save.schemaVersion).toBe(15);
    const parsed = parseSave(JSON.stringify(v15Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v15Save, setup: { ...v15Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION }); // v21 → v22 adds the summer season
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    expect(parseSave(JSON.stringify(match.snapshot(FIXED_DATE))).ok).toBe(true);
  });
});

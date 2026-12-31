import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v19Save from './fixtures/v19-m27.json';
import { migrate } from './index';
import { v19ToV20 } from './v19ToV20';

/* fixtures/v19-m27.json: a real M27 (schema v19) save (the default save sim after one minute), made before the bump. */

describe('v19 → v20 migration', () => {
  it('reshapes nothing: only the optional buildQueue component is new', () => {
    const data = { schemaVersion: 19, setup: { mission: 'salt_mine' }, entities: [], gameTimeMs: 5 };
    expect(v19ToV20(data)).toEqual(data);
    expect(migrate(data, 20)).toEqual({ ok: true, data: { ...data, schemaVersion: 20 } });
  });

  it('the v19 fixture migrates unchanged and plays on', () => {
    expect(v19Save.schemaVersion).toBe(19);
    const parsed = parseSave(JSON.stringify(v19Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v19Save, setup: { ...v19Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION }); // v21 → v22 adds the summer season
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    expect(parseSave(JSON.stringify(match.snapshot(FIXED_DATE))).ok).toBe(true);
  });
});

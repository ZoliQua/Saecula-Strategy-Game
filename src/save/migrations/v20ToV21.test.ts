import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v20Save from './fixtures/v20-m35.json';
import { migrate } from './index';
import { v20ToV21 } from './v20ToV21';

/* fixtures/v20-m35.json: a real M35 (schema v20) save (the default save sim after one minute), made before the bump. */

describe('v20 → v21 migration', () => {
  it('reshapes nothing: only the optional shelter component is new', () => {
    const data = { schemaVersion: 20, setup: { mission: 'salt_mine' }, entities: [], gameTimeMs: 5 };
    expect(v20ToV21(data)).toEqual(data);
    expect(migrate(data, 21)).toEqual({ ok: true, data: { ...data, schemaVersion: 21 } });
  });

  it('the v20 fixture migrates unchanged and plays on', () => {
    expect(v20Save.schemaVersion).toBe(20);
    const parsed = parseSave(JSON.stringify(v20Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v20Save, setup: { ...v20Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION }); // v21 → v22 adds the summer season
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    expect(parseSave(JSON.stringify(match.snapshot(FIXED_DATE))).ok).toBe(true);
  });
});

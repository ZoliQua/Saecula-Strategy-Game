import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v16Save from './fixtures/v16-m24.json';
import { migrate } from './index';
import { v16ToV17 } from './v16ToV17';

/* fixtures/v16-m24.json: a real M24 (schema v16) save (the default save sim after one minute), made before the bump. */

describe('v16 → v17 migration', () => {
  it('reshapes nothing: only the optional rallyPoint component is new', () => {
    const data = { schemaVersion: 16, setup: { mission: 'salt_mine' }, entities: [], gameTimeMs: 5 };
    expect(v16ToV17(data)).toEqual(data);
    expect(migrate(data, 17)).toEqual({ ok: true, data: { ...data, schemaVersion: 17 } });
  });

  it('the v16 fixture migrates unchanged and plays on', () => {
    expect(v16Save.schemaVersion).toBe(16);
    const parsed = parseSave(JSON.stringify(v16Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v16Save, setup: { ...v16Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION }); // v21 → v22 adds the summer season
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    expect(parseSave(JSON.stringify(match.snapshot(FIXED_DATE))).ok).toBe(true);
  });
});

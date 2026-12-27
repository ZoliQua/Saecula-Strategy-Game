import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../../ai/testing/headlessMatch';
import { parseSave } from '../parse';
import { SCHEMA_VERSION } from '../schema';
import { FIXED_DATE, MIN, STEP_MS } from '../savedMatch.testkit';
import v17Save from './fixtures/v17-m25.json';
import { migrate } from './index';
import { v17ToV18 } from './v17ToV18';

/* fixtures/v17-m25.json: a real M25 (schema v17) save (the default save sim after one minute), made before the bump. */

describe('v17 → v18 migration', () => {
  it('reshapes nothing: only the optional attackMove, waypoints and engage components are new', () => {
    const data = { schemaVersion: 17, setup: { mission: 'salt_mine' }, entities: [], gameTimeMs: 5 };
    expect(v17ToV18(data)).toEqual(data);
    expect(migrate(data, 18)).toEqual({ ok: true, data: { ...data, schemaVersion: 18 } });
  });

  it('the v17 fixture migrates unchanged and plays on', () => {
    expect(v17Save.schemaVersion).toBe(17);
    const parsed = parseSave(JSON.stringify(v17Save));
    if (!parsed.ok) throw new Error(`fixture did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual({ ...v17Save, setup: { ...v17Save.setup, season: 'summer' }, schemaVersion: SCHEMA_VERSION }); // v21 → v22 adds the summer season
    const match = resumeHeadlessMatch(parsed.save);
    match.run(MIN, STEP_MS);
    expect(parseSave(JSON.stringify(match.snapshot(FIXED_DATE))).ok).toBe(true);
  });
});

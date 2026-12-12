import { describe, expect, it } from 'vitest';
import { resumeHeadlessMatch } from '../ai/testing/headlessMatch';
import { parseSave } from './parse';
import { SCHEMA_VERSION } from './schema';
import { FIXED_DATE, STEP_MS, savableMatch } from './savedMatch.testkit';

describe('save round trip with the M26 orders', () => {
  it("a unit's attack-move, waypoints and self-picked fight survive a save and load", () => {
    const match = savableMatch();
    match.run(1_000, STEP_MS);
    const [a, b] = match.world.entities.filter((e) => e.unit?.unitType === 'villager' && e.owner?.playerId === 1);
    match.world.addComponent(a!, 'attackMove', { target: { tx: 30, ty: 31 } });
    match.world.addComponent(b!, 'waypoints', [
      { tx: 4, ty: 5 },
      { tx: 6, ty: 7 },
    ]);
    match.world.addComponent(b!, 'engage', { anchor: { tx: 8, ty: 9 } });
    const s1 = match.snapshot(FIXED_DATE);
    expect(s1.schemaVersion).toBe(SCHEMA_VERSION);
    const parsed = parseSave(JSON.stringify(s1));
    if (!parsed.ok) throw new Error(`did not parse: ${parsed.reason}`);
    expect(parsed.save).toEqual(s1);
    const restored = resumeHeadlessMatch(parsed.save);
    const ra = restored.world.entities.find((e) => e.id === a!.id)!;
    const rb = restored.world.entities.find((e) => e.id === b!.id)!;
    expect(ra.attackMove).toEqual({ target: { tx: 30, ty: 31 } });
    expect(rb.waypoints).toEqual([
      { tx: 4, ty: 5 },
      { tx: 6, ty: 7 },
    ]);
    expect(rb.engage).toEqual({ anchor: { tx: 8, ty: 9 } });
    expect(restored.snapshot(FIXED_DATE)).toEqual(s1);
  });

  it("a fighter's stance and patrol (M27) survive a save and load", () => {
    const match = savableMatch();
    match.run(1_000, STEP_MS);
    const [a, b] = match.world.entities.filter((e) => e.unit?.unitType === 'villager' && e.owner?.playerId === 1);
    match.world.addComponent(a!, 'stance', 'standGround');
    match.world.addComponent(b!, 'stance', 'defensive');
    match.world.addComponent(b!, 'patrol', { a: { tx: 1, ty: 2 }, b: { tx: 3, ty: 4 } });
    const s1 = match.snapshot(FIXED_DATE);
    const parsed = parseSave(JSON.stringify(s1));
    if (!parsed.ok) throw new Error(`did not parse: ${parsed.reason}`);
    const restored = resumeHeadlessMatch(parsed.save);
    const ra = restored.world.entities.find((e) => e.id === a!.id)!;
    const rb = restored.world.entities.find((e) => e.id === b!.id)!;
    expect(ra.stance).toBe('standGround');
    expect(rb.stance).toBe('defensive');
    expect(rb.patrol).toEqual({ a: { tx: 1, ty: 2 }, b: { tx: 3, ty: 4 } });
    expect(restored.snapshot(FIXED_DATE)).toEqual(s1);
  });

  it("a villager's build queue (M28) survives a save and load", () => {
    const match = savableMatch();
    match.run(1_000, STEP_MS);
    const v = match.world.entities.find((e) => e.unit?.unitType === 'villager' && e.owner?.playerId === 1)!;
    match.world.addComponent(v, 'buildQueue', [40, 41]);
    const s1 = match.snapshot(FIXED_DATE);
    const parsed = parseSave(JSON.stringify(s1));
    if (!parsed.ok) throw new Error(`did not parse: ${parsed.reason}`);
    const restored = resumeHeadlessMatch(parsed.save);
    expect(restored.world.entities.find((e) => e.id === v.id)!.buildQueue).toEqual([40, 41]);
    expect(restored.snapshot(FIXED_DATE)).toEqual(s1);
  });

  it('malformed M26, M27 and M28 orders are a corrupt save', () => {
    const match = savableMatch();
    const v = match.world.entities.find((e) => e.unit?.unitType === 'villager')!;
    for (const bad of [{ attackMove: { target: { tx: 3 } } }, { waypoints: [{ ty: 1 }] }, { engage: {} }, { stance: 'aggressive' }, { patrol: { a: { tx: 1, ty: 1 } } }, { buildQueue: [1.5] }, { buildQueue: Array.from({ length: 9 }, (_, i) => i) }]) {
      const s = match.snapshot(FIXED_DATE);
      const e = s.entities.find((x) => x.id === v.id)!;
      Object.assign(e.components as Record<string, unknown>, bad);
      expect(parseSave(JSON.stringify(s)).ok).toBe(false);
    }
  });
});

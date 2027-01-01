import { describe, expect, it } from 'vitest';
import { seasonPipelinesActive, setSeasonPipelinesActive } from './seasonGate';

describe('season pipeline gate (M37)', () => {
  it('is off for a scene that never switched on (summer pays nothing)', () => {
    expect(seasonPipelinesActive({})).toBe(false);
  });

  it('follows on and off per scene, and scenes do not share the flag', () => {
    const a = {};
    const b = {};
    setSeasonPipelinesActive(a, true);
    expect(seasonPipelinesActive(a)).toBe(true);
    expect(seasonPipelinesActive(b)).toBe(false);
    setSeasonPipelinesActive(a, true);
    expect(seasonPipelinesActive(a)).toBe(true);
    setSeasonPipelinesActive(a, false);
    expect(seasonPipelinesActive(a)).toBe(false);
  });
});

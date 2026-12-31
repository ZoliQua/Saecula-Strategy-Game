import type { Migration } from './index';

/**
 * v21 (M36) → v22 (M37): the setup gains `season`. Every older save played in
 * today's (summer) look, so it gets the fixed summer season and loads looking
 * exactly as before. A setup that is not an object is left for the schema
 * to reject.
 */
export const v21ToV22: Migration = (data) => {
  const setup = data['setup'];
  if (typeof setup !== 'object' || setup === null || Array.isArray(setup)) return data;
  return { ...data, setup: { ...setup, season: 'summer' } };
};

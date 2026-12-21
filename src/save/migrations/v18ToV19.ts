import type { Migration } from './index';

/**
 * v18 (M26) → v19 (M27): no reshaping. A unit may now carry the human
 * fighter's stance and patrol (the optional `stance` and `patrol`
 * components); no v18 save has one. The step exists so the version number is
 * explicit: a v18 reader would reject a v19 save that has them.
 */
export const v18ToV19: Migration = (data) => data;

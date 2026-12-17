import type { Migration } from './index';

/**
 * v16 (M24) → v17 (M25): no reshaping. A trainer may now carry a rally
 * point (the optional `rallyPoint` component); no v16 save has one. The
 * step exists so the version number is explicit: a v16 reader would reject
 * a v17 save with a rally point.
 */
export const v16ToV17: Migration = (data) => data;

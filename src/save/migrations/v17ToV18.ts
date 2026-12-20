import type { Migration } from './index';

/**
 * v17 (M25) → v18 (M26): no reshaping. A unit may now carry the human's
 * attack-move, queued waypoints and a self-picked fight (the optional
 * `attackMove`, `waypoints` and `engage` components); no v17 save has one.
 * The step exists so the version number is explicit: a v17 reader would
 * reject a v18 save that has them.
 */
export const v17ToV18: Migration = (data) => data;

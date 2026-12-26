import type { Migration } from './index';

/**
 * v20 (M28) → v21 (M36): no reshaping. A villager may now carry the town
 * bell's `shelter` component, and a town centre a `cargo` of sheltering
 * villagers; no v20 save has either. The step exists so the version number is
 * explicit: a v20 reader would reject a v21 save that has them.
 */
export const v20ToV21: Migration = (data) => data;

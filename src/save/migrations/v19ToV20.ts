import type { Migration } from './index';

/**
 * v19 (M27) → v20 (M28): no reshaping. A villager may now carry the human's
 * queued building sites (the optional `buildQueue` component); no v19 save has
 * one. The step exists so the version number is explicit: a v19 reader would
 * reject a v20 save that has it.
 */
export const v19ToV20: Migration = (data) => data;

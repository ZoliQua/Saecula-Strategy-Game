import type { Migration } from './index';

/**
 * v15 (M21) → v16 (M24): no reshaping. The setup's mission enum widened with
 * the chapter-3 missions (salt_mine, janissaries, winged_hussars). The step
 * exists so the version number is explicit: a v15 reader would reject a v16
 * save of one of them.
 */
export const v15ToV16: Migration = (data) => data;

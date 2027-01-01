import { SCAFFOLD } from '../../../config/visual';
import { ART_SCALE } from '../../../iso/art/canvas';
import type { BuildingType } from '../../../types';
import { siteShownHeight } from './siteLook';

/** A band of texture rows. */
export interface Rows {
  readonly y: number;
  readonly h: number;
}

/** Overlay rows (overlay pixels) to show: from the work front down to the bottom. */
export function scaffoldCrop(frameH: number, t: number, scale: number = SCAFFOLD.scale): Rows {
  const top = Math.max(0, frameH - siteShownHeight(frameH, t) - SCAFFOLD.leadPx * ART_SCALE);
  const y = Math.floor(top * scale);
  return { y, h: Math.ceil(frameH * scale) - y };
}

/** Base-texture rows of the not yet built part (drawn as a faint plan). */
export function ghostCrop(frameH: number, t: number): Rows {
  return { y: 0, h: Math.max(0, frameH - siteShownHeight(frameH, t)) };
}

/** Whether a building of this type and frame height gets scaffolding. */
export function wantsScaffold(type: BuildingType, frameH: number): boolean {
  return !(SCAFFOLD.skipTypes as readonly string[]).includes(type) && frameH >= SCAFFOLD.minFramePx * ART_SCALE;
}

/** Scaffold opacity `msSince` after completion: 1 → 0 linearly. */
export function fadeOutAlpha(msSince: number): number {
  return Math.min(1, Math.max(0, 1 - msSince / SCAFFOLD.fadeOutMs));
}

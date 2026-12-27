import { SEASONS } from '../config/visual';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type SeasonSetting = 'cycle' | Season;

export const SEASON_ORDER: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_SETTINGS: readonly SeasonSetting[] = ['cycle', ...SEASON_ORDER];

export interface SeasonState {
  current: Season;
  next: Season;
  /** 0..1 toward `next`; non-zero only in the last `SEASONS.blendMs` of the season. */
  blend: number;
  /** Game ms until the current season ends; Infinity when fixed. */
  remainingMs: number;
}

function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** Pure season at `gameMs`: cycles spring → summer → autumn → winter, or holds a fixed season. */
export function seasonAt(gameMs: number, setting: SeasonSetting): SeasonState {
  if (setting !== 'cycle') {
    return { current: setting, next: setting, blend: 0, remainingMs: Infinity };
  }
  const ms = Number.isFinite(gameMs) ? Math.max(0, gameMs) : 0;
  const index = Math.floor(ms / SEASONS.lengthMs);
  const into = ms - index * SEASONS.lengthMs;
  const n = SEASON_ORDER.length;
  const current = SEASON_ORDER[index % n] as Season;
  const next = SEASON_ORDER[(index + 1) % n] as Season;
  const blend = smoothstep((into - (SEASONS.lengthMs - SEASONS.blendMs)) / SEASONS.blendMs);
  return { current, next, blend, remainingMs: SEASONS.lengthMs - into };
}

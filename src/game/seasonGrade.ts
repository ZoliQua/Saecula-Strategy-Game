import { SEASON_GRADE } from '../config/visual';
import type { SeasonState } from './seasons';

/** The season colour transform's strengths (M37), each 0..1; all zeros is the summer picture. */
export interface SeasonGrade {
  greenToAutumn: number;
  greenBoost: number;
  snow: number;
  bare: number;
  waterCold: number;
}

const KEYS: readonly (keyof SeasonGrade)[] = ['greenToAutumn', 'greenBoost', 'snow', 'bare', 'waterCold'];

/** The grade at a season state: the current season's targets mixed toward the next by `blend`. */
export function seasonGrade(s: SeasonState): SeasonGrade {
  const a = SEASON_GRADE[s.current];
  const b = SEASON_GRADE[s.next];
  const t = Math.min(1, Math.max(0, s.blend));
  const g = { greenToAutumn: 0, greenBoost: 0, snow: 0, bare: 0, waterCold: 0 };
  for (const k of KEYS) g[k] = a[k] + (b[k] - a[k]) * t;
  return g;
}

/** True when the grade changes nothing (summer), so the renderer may skip it. */
export function isIdentityGrade(g: SeasonGrade): boolean {
  return KEYS.every((k) => g[k] === 0);
}

import { WIND } from '../config/visual';
import { createRng } from '../map/random';
import type { SeasonState } from './seasons';
import { WEATHER_KINDS, type WeatherState } from './weather';
import { weatherWeight } from './weatherFx';

/** Unit screen-space wind direction. */
export interface WindDir {
  readonly x: number;
  readonly y: number;
}

const TWO_PI = Math.PI * 2;

/** `v` when finite, else `fallback`. */
function fin(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

/** Wind strength 0..1 of the weather, cross-faded with the weather fade. */
export function windStrength(w: WeatherState): number {
  let sum = 0;
  for (const k of WEATHER_KINDS) sum += weatherWeight(w, k) * WIND.strength[k];
  return fin(sum);
}

/** Per-match wind direction: a unit vector within the cone around screen +x. */
export function windDirection(seed: number): WindDir {
  const rng = createRng(((fin(seed) | 0) ^ 0x57a1d) >>> 0);
  const a = ((rng() * 2 - 1) * WIND.dirConeDeg * Math.PI) / 180;
  return { x: Math.cos(a), y: Math.sin(a) };
}

/** Gust multiplier at a world point: a front travelling downwind; in [1, 1 + amp × strength]. */
export function gust(worldX: number, worldY: number, tSec: number, dir: WindDir, strength: number): number {
  const s = fin(strength);
  if (s <= 0) return 1;
  const g = WIND.gust;
  const k = TWO_PI / g.wavelengthPx;
  const arg = k * (fin(worldX) * dir.x + fin(worldY) * dir.y) - g.rate * fin(tSec);
  return 1 + g.amp * s * Math.pow(Math.max(0, Math.sin(arg)), g.sharp);
}

/** Fraction of the reach the tip moves, for a sway phase at time `tSec`. */
export function swayLean(phase: number, tSec: number, strength: number, g: number): number {
  const sw = WIND.sway;
  const t = fin(tSec);
  const p = fin(phase);
  const osc = sw.mix[0] * Math.sin(sw.rates[0] * t + p) + sw.mix[1] * Math.sin(sw.rates[1] * t + 2 * p);
  return fin(strength) * fin(g, 1) * (sw.lean * osc + sw.bias);
}

/** Horizontal tip displacement (screen px) at reach `reachPx`; the GLSL mirrors this. */
export function swayDx(
  reachPx: number,
  phase: number,
  worldX: number,
  worldY: number,
  tSec: number,
  dir: WindDir,
  strength: number,
): number {
  const g = gust(worldX, worldY, tSec, dir, strength);
  return fin(reachPx) * swayLean(phase, tSec, strength, g) * dir.x;
}

/** Seconds modulo the seamless wrap period; always ≥ 0. */
export function wrapTime(ms: number): number {
  const s = fin(ms) / 1000;
  const m = s % WIND.sway.wrapSec;
  return m < 0 ? m + WIND.sway.wrapSec : m;
}

/** How autumnal the foliage is, 0..1, blended across season changes. */
export function autumnWeight(s: SeasonState): number {
  const b = Math.min(1, Math.max(0, fin(s.blend)));
  return (s.current === 'autumn' ? 1 - b : 0) + (s.next === 'autumn' ? b : 0);
}

/** Tree variants that shed leaves (deciduous). */
export function isDeciduous(variant: number): boolean {
  return variant === 1 || variant === 3 || variant === 5 || variant === 6;
}

/** Falling leaves per second over the view. */
export function leafRate(autumn: number, strength: number, w: WeatherState): number {
  const L = WIND.leaves;
  const a = Math.min(1, Math.max(0, fin(autumn)));
  const boost = 1 + (L.stormBoost - 1) * weatherWeight(w, 'storm');
  return L.perSec * a * Math.max(L.minWind, fin(strength)) * boost * (1 - weatherWeight(w, 'snow'));
}

import { WEATHER, WEATHER_FX } from '../config/visual';
import type { SeasonState } from './seasons';
import { WEATHER_KINDS, type Weather, type WeatherState } from './weather';

/** What the weather effects draw at one moment (M37); pure, no Phaser. */
export interface WeatherFxParams {
  /** Precipitation particles alive (0..WEATHER.maxDrops). */
  rate: number;
  /** Which particles: rain streaks, snowflakes, or none. */
  kind: 'rain' | 'snow' | null;
  /** The fog veil's alpha, 0..1. */
  fogAlpha: number;
  /** Light scale (ambient and sun), 1 = clear. */
  ambientScale: number;
  /** Mean ms between lightning strikes, or null (no lightning). */
  lightningEveryMs: number | null;
  /** 0..1: rain slant, snow drift and the wind loop. */
  wind: number;
  /** Storm share 0..1 (the lightning chance per slot scales with it). */
  storm: number;
  /** The veil colour (0xRRGGBB), by season. */
  veilTint: number;
}

/** How much of `kind` the cross-fade holds (previous fading out, current fading in). */
export function weatherWeight(w: WeatherState, kind: Weather): number {
  const f = Math.min(1, Math.max(0, w.fade));
  return (w.current === kind ? f : 0) + (w.previous === kind ? 1 - f : 0);
}

function mix(w: WeatherState, table: Readonly<Record<Weather, number>>): number {
  let sum = 0;
  for (const k of WEATHER_KINDS) sum += weatherWeight(w, k) * table[k];
  return sum;
}

/** The effect parameters for weather `w` in season `s`, blended by the fade. */
export function weatherFxParams(w: WeatherState, s: SeasonState): WeatherFxParams {
  const d = WEATHER_FX.density;
  const rain = WEATHER.maxDrops * (weatherWeight(w, 'rain') * d.rain + weatherWeight(w, 'storm') * d.storm);
  const snow = WEATHER.maxDrops * weatherWeight(w, 'snow') * d.snow;
  const kind = rain <= 0 && snow <= 0 ? null : rain >= snow ? 'rain' : 'snow';
  const rate = Math.min(WEATHER.maxDrops, kind === 'rain' ? rain : kind === 'snow' ? snow : 0);
  const storm = weatherWeight(w, 'storm');
  const l = WEATHER_FX.lightning;
  return {
    rate,
    kind,
    fogAlpha: mix(w, WEATHER_FX.veil),
    ambientScale: mix(w, WEATHER_FX.ambient),
    lightningEveryMs: storm >= l.minStorm ? l.slotMs / (l.chance * storm) : null,
    wind: mix(w, WEATHER_FX.wind),
    storm,
    veilTint: WEATHER_FX.veilTint[s.current],
  };
}

/** One lightning strike: game ms of the flash, real ms until its thunder, loudness 0.6..1. */
export interface Strike {
  atMs: number;
  thunderDelayMs: number;
  power: number;
}

/** A 32-bit integer hash to 0..1 (no state: the same seed and slot always give the same strike). */
function unit(seed: number, slot: number, salt: number): number {
  let h = (seed ^ Math.imul(slot + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The lightning slot that holds game time `gameMs`. */
export function strikeSlot(gameMs: number): number {
  return Math.floor(Math.max(0, gameMs) / WEATHER_FX.lightning.slotMs);
}

/**
 * The strike in lightning slot `slot`, if any: deterministic from the seed
 * (a replay or a reload flashes at the same game moments), likelier with
 * more storm, none below `minStorm`.
 */
export function strikeIn(seed: number, slot: number, storm: number): Strike | null {
  const l = WEATHER_FX.lightning;
  if (storm < l.minStorm) return null;
  if (unit(seed, slot, 0) >= l.chance * Math.min(1, storm)) return null;
  const [lo, hi] = l.thunderMs;
  return {
    atMs: (slot + 0.05 + unit(seed, slot, 1) * 0.85) * l.slotMs,
    thunderDelayMs: lo + unit(seed, slot, 2) * (hi - lo),
    power: 0.6 + 0.4 * unit(seed, slot, 3),
  };
}

/**
 * The lightning flash's overlay alpha `ms` (real) after the strike: a
 * quick bright flicker, a dip, a second weaker flash, gone by `flashMs`;
 * never above `flashAlpha` × power (bright, not blinding).
 */
export function flashAlpha(ms: number, power: number): number {
  const { flashMs, flashAlpha: peak } = WEATHER_FX.lightning;
  if (!(ms >= 0) || ms >= flashMs) return 0;
  const t = ms / flashMs;
  let k: number;
  if (t < 0.15) k = t / 0.15;
  else if (t < 0.35) k = 1 - ((t - 0.15) / 0.2) * 0.7;
  else if (t < 0.5) k = 0.3 + ((t - 0.35) / 0.15) * 0.45;
  else k = 0.75 * (1 - (t - 0.5) / 0.5);
  return peak * Math.min(1, Math.max(0, power)) * Math.max(0, k);
}

/**
 * Emitter timing that keeps about `alive` particles of mean life `lifeMs`
 * on screen: `quantity` every `frequency` ms, at most one burst per ~16 ms
 * frame. Null when nothing should be emitted.
 */
export function emission(alive: number, lifeMs: number): { frequency: number; quantity: number } | null {
  if (!(alive >= 1) || !(lifeMs > 0)) return null;
  const perSec = alive / (lifeMs / 1000);
  const quantity = Math.max(1, Math.ceil((perSec * 16) / 1000));
  return { frequency: (quantity * 1000) / perSec, quantity };
}

/** Wanted alive count and hard cap of each precipitation emitter (splashes count as drops). */
export interface Precipitation {
  readonly rain: number;
  readonly splash: number;
  readonly snow: number;
  /** maxAliveParticles per emitter: never 0 (Phaser reads 0 as "no limit"), summed ≤ WEATHER.maxDrops. */
  readonly caps: { readonly rain: number; readonly splash: number; readonly snow: number };
}

/**
 * Splits `p.rate` into rain streaks, splashes and flakes, and shares one budget of
 * WEATHER.maxDrops between the three emitters' caps (each gets ~15 % headroom over its
 * wanted count, scaled down together when they would overrun the budget).
 */
export function precipitation(p: WeatherFxParams, budget: number = WEATHER.maxDrops): Precipitation {
  const drops = p.kind === 'rain' ? Math.round(p.rate) : 0;
  const splash = Math.round(drops * WEATHER_FX.rain.splashShare);
  const rain = drops - splash;
  const snow = p.kind === 'snow' ? Math.round(p.rate) : 0;
  const want = [rain, splash, snow].map((a) => (a >= 1 ? Math.ceil(a * 1.15) + 2 : 0));
  const idle = want.filter((c) => c === 0).length;
  const room = Math.max(0, budget - idle);
  const total = want.reduce((a, b) => a + b, 0);
  const k = total > room ? room / total : 1;
  const [cr, cs, cn] = want.map((c) => (c === 0 ? 1 : Math.max(1, Math.floor(c * k)))) as [number, number, number];
  return { rain, splash, snow, caps: { rain: cr, splash: cs, snow: cn } };
}

/**
 * Which seeded strike is due, slot by slot on the game clock. On the first
 * look after `reset` (a load mid-slot, effects switched back on) a strike
 * whose moment has already passed is skipped, not fired at once.
 */
export class StrikeClock {
  private slot = -1;
  private strike: Strike | null = null;

  constructor(private readonly seed: number) {}

  /** Forget the current slot: the next look is a fresh one. */
  reset(): void {
    this.slot = -1;
    this.strike = null;
  }

  /** The strike that falls due at `gameMs` (once), or null. `storm` null: no lightning now. */
  due(gameMs: number, storm: number | null): Strike | null {
    const slot = strikeSlot(gameMs);
    if (slot !== this.slot) {
      const fresh = this.slot === -1;
      this.slot = slot;
      const s = storm === null ? null : strikeIn(this.seed, slot, storm);
      this.strike = s && !(fresh && s.atMs < gameMs) ? s : null;
    }
    const s = this.strike;
    if (!s || gameMs < s.atMs) return null;
    this.strike = null;
    return s;
  }
}

import { WEATHER } from '../config/visual';
import { createRng } from '../map/random';
import { seasonAt, type Season, type SeasonSetting } from './seasons';

export type Weather = 'clear' | 'rain' | 'storm' | 'snow' | 'fog';

/** Every weather, in display order. */
export const WEATHER_KINDS: readonly Weather[] = ['clear', 'rain', 'storm', 'snow', 'fog'];

export interface WeatherState {
  current: Weather;
  previous: Weather;
  /** 0..1 cross-fade into `current` after the spell start. */
  fade: number;
}

const KINDS: readonly Weather[] = ['clear', 'rain', 'storm', 'snow', 'fog'];

/** Weather of one spell: a deterministic draw from the odds of the season at its start. */
function spellWeather(spell: number, seed: number, setting: SeasonSetting): Weather {
  const season: Season = seasonAt(spell * WEATHER.spellMs, setting).current;
  const rng = createRng(((seed >>> 0) ^ Math.imul(spell + 1, 0x9e3779b1)) >>> 0);
  rng(); // discard the first value: nearby seeds correlate there
  const roll = rng();
  const odds = WEATHER.odds[season];
  let acc = 0;
  let last: Weather = 'clear';
  for (const kind of KINDS) {
    if (odds[kind] <= 0) continue;
    acc += odds[kind];
    last = kind;
    if (roll < acc) return kind;
  }
  return last;
}

/** Pure weather schedule: same (gameMs, seed, setting) always gives the same state. */
export function weatherAt(gameMs: number, seed: number, setting: SeasonSetting): WeatherState {
  const ms = Number.isFinite(gameMs) ? Math.max(0, gameMs) : 0;
  const spell = Math.floor(ms / WEATHER.spellMs);
  const current = spellWeather(spell, seed, setting);
  if (spell === 0) return { current, previous: current, fade: 1 };
  const previous = spellWeather(spell - 1, seed, setting);
  const fade = Math.min(1, (ms - spell * WEATHER.spellMs) / WEATHER.fadeMs);
  return { current, previous, fade };
}

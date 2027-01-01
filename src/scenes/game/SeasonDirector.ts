import { WEATHER } from '../../config/visual';
import type { GameSetupConfig } from '../../game/GameSetupConfig';
import { isIdentityGrade, seasonGrade, type SeasonGrade } from '../../game/seasonGrade';
import { seasonAt, type SeasonState } from '../../game/seasons';
import { weatherAt, type Weather, type WeatherState } from '../../game/weather';
import type { SeasonTarget } from '../../map/seasonTarget';

/**
 * What the season look drives (M37). The director calls each method only
 * on change; the optional hooks let the snow overlay and the weather
 * effects follow without polling.
 */
export interface SeasonPort {
  /** New colour-grade strengths (moved by more than GRADE_STEP, or onto an exact endpoint). */
  setGrade(g: SeasonGrade): void;
  /** true: terrain and trees on the season pipelines; false: the plain lit pipeline (summer = today's look). */
  usePipeline(season: boolean): void;
  /** The weather (or its fade) or the current season changed. */
  /**
   * Weather changed: a new kind or season, a fade step above 0.01, or the
   * fade reaching 1. Fade steps make this fire many times during a ~20 s
   * fade, so subscribers must stay cheap (set a value, no rebuilds).
   */
  onWeather?(w: WeatherState, s: SeasonState): void;
  /** The grade's snow amount changed (0..1). */
  onSnow?(amount: number): void;
}

/** Grade moves smaller than this are not pushed to the GPU (a 60 s blend is ~0.0003 per frame). */
const GRADE_STEP = 0.002;
/** Weather fade moves smaller than this do not fire onWeather. */
const FADE_STEP = 0.01;

const KEYS: readonly (keyof SeasonGrade)[] = ['greenToAutumn', 'greenBoost', 'snow', 'bare', 'waterCold'];

function gradeMoved(prev: SeasonGrade, next: SeasonGrade): boolean {
  return KEYS.some((k) => {
    const d = Math.abs(next[k] - prev[k]);
    // An exact endpoint is always reached, so a blend never stops just short of the target.
    return d > GRADE_STEP || (d > 0 && (next[k] === 0 || next[k] === 1));
  });
}

/**
 * Turns game time into the season look: the season and weather are pure
 * functions of game ms, the seed and the setup (seasons.ts, weather.ts),
 * so a restored save shows the right season on its first frame, a paused
 * game freezes, and game speed follows. No Phaser here (see seasonPortFor).
 */
export class SeasonDirector {
  private lastMs = Number.NaN;
  private grade: SeasonGrade | null = null;
  private pipelineOn: boolean | null = null;
  private snow = Number.NaN;
  private shownWeather: WeatherState | null = null;
  private shownSeason: SeasonState['current'] | null = null;
  private seasonState: SeasonState;
  private weatherState: WeatherState;
  /** A dev override (window.__weather): the forced weather, faded in from what showed when it was set. */
  private forced: { weather: Weather; previous: Weather; fromMs: number } | null = null;

  constructor(
    private readonly port: SeasonPort,
    private readonly setup: Pick<GameSetupConfig, 'season' | 'seed'>,
  ) {
    this.seasonState = seasonAt(0, setup.season);
    this.weatherState = weatherAt(0, setup.seed, setup.season);
  }

  get season(): SeasonState {
    return this.seasonState;
  }

  get weather(): WeatherState {
    return this.weatherState;
  }

  /** Brings the look to game time `gameMs` (call every frame; repeated ms is a no-op). */
  apply(gameMs: number): void {
    if (gameMs === this.lastMs) return;
    this.lastMs = gameMs;
    const s = seasonAt(gameMs, this.setup.season);
    const w = this.forcedAt(gameMs) ?? weatherAt(gameMs, this.setup.seed, this.setup.season);
    this.seasonState = s;
    this.weatherState = w;

    const g = seasonGrade(s);
    const on = !isIdentityGrade(g);
    // Switch on before the first non-identity grade, off after the identity one.
    if (on && this.pipelineOn !== true) this.setPipeline(true);
    if (!this.grade || gradeMoved(this.grade, g)) {
      this.grade = g;
      this.port.setGrade(g);
      if (g.snow !== this.snow) {
        this.snow = g.snow;
        this.port.onSnow?.(g.snow);
      }
    }
    if (!on && this.pipelineOn !== false) this.setPipeline(false);

    const prev = this.shownWeather;
    const changed =
      !prev ||
      prev.current !== w.current ||
      prev.previous !== w.previous ||
      this.shownSeason !== s.current ||
      Math.abs(prev.fade - w.fade) > FADE_STEP ||
      (w.fade === 1 && prev.fade !== 1);
    if (changed) {
      this.shownWeather = w;
      this.shownSeason = s.current;
      this.port.onWeather?.(w, s);
    }
  }

  /**
   * Forces the weather (dev only, `window.__weather`; Task 6's texmem
   * --winter): it fades in from the weather showing now over
   * WEATHER.fadeMs of game time. null returns to the seeded schedule.
   */
  forceWeather(weather: Weather | null): void {
    const at = Number.isFinite(this.lastMs) ? this.lastMs : 0;
    const showing = this.weatherState.fade >= 0.5 ? this.weatherState.current : this.weatherState.previous;
    this.forced = weather ? { weather, previous: showing, fromMs: at } : null;
    // Re-apply on the next frame even when the game is paused.
    this.lastMs = Number.NaN;
  }

  private forcedAt(gameMs: number): WeatherState | null {
    const f = this.forced;
    if (!f) return null;
    const fade = f.weather === f.previous ? 1 : Math.min(1, Math.max(0, (gameMs - f.fromMs) / WEATHER.fadeMs));
    return { current: f.weather, previous: f.previous, fade };
  }

  private setPipeline(on: boolean): void {
    this.pipelineOn = on;
    this.port.usePipeline(on);
  }
}


/**
 * A port onto `target`, with the snow amount forwarded to `snow` (roof
 * overlays); `pipelinesReady` false (canvas renderer, lighting off,
 * pipelines not registered) makes it a no-op: summer colours stay, and no
 * snow lands on roofs over green grass.
 */
export function seasonPortFor(
  target: SeasonTarget,
  pipelinesReady: boolean,
  snow?: (amount: number) => void,
  weather?: (w: WeatherState, s: SeasonState) => void,
): SeasonPort {
  // Weather (particles, light, sound, HUD chip) needs no season pipelines: it is forwarded either way.
  const onWeather = weather ? { onWeather: weather } : {};
  if (!pipelinesReady) return { setGrade: () => undefined, usePipeline: () => undefined, ...onWeather };
  return {
    ...onWeather,
    setGrade: (g) => {
      target.setGrade(g);
      target.setWaterCold(g.waterCold);
    },
    usePipeline: (on) => target.setSeasonPipelines(on),
    ...(snow ? { onSnow: snow } : {}),
  };
}

import { WEATHER_AUDIO } from '../config/audio';
import type { LoopSink } from './AudioManager';

/** Loop changes smaller than this are not sent (the manager glides anyway). */
const STEP = 0.01;

/**
 * The weather's sound (M37): a rain bed and a wind bed on the SFX
 * channel, and distant thunder after a lightning flash. `set` takes the
 * intensities (0..1) from the weather effects; `update` (real ms) breathes
 * gusts into the wind and a slow pitch drift into the rain, so the short
 * loops never sound like loops. Deterministic: no Math.random.
 */
export class WeatherAudio {
  private rain = 0;
  private wind = 0;
  private t = 0;
  private paused = false;
  private sent = { rain: -1, wind: -1, rate: 1 };

  constructor(private readonly sink: LoopSink) {}

  /** Rain and wind intensities, 0..1. */
  set(rain: number, wind: number): void {
    this.rain = clamp01(rain);
    this.wind = clamp01(wind);
    this.flush();
  }

  /** Per real frame: gusts and pitch drift. */
  update(realMs: number): void {
    this.t += Math.max(0, realMs);
    this.flush();
  }

  /** A thunder clap at `power` 0..1 (the flash came first). */
  thunder(power: number): void {
    if (this.paused) return;
    this.sink.playSFX('thunder', WEATHER_AUDIO.thunder * clamp01(power));
  }

  /** Mute the beds while the match is paused (pause menu, game over, lost context); `resume` brings them back. */
  pause(): void {
    this.paused = true;
    this.flush();
  }

  resume(): void {
    this.paused = false;
    this.flush();
  }

  /** Silence (effects off, or the match ended). */
  stop(): void {
    this.rain = 0;
    this.wind = 0;
    this.flush();
  }

  /** The wind's gust factor now, 1 − gustDepth .. 1 (two slow, unrelated sines). */
  gust(): number {
    const s = 0.6 * Math.sin(this.t * 0.00041) + 0.4 * Math.sin(this.t * 0.00113 + 1.3);
    return 1 - WEATHER_AUDIO.gustDepth * (0.5 - 0.5 * s);
  }

  private flush(): void {
    const on = this.paused ? 0 : 1;
    const rain = on * this.rain * WEATHER_AUDIO.rain;
    const wind = on * this.wind * WEATHER_AUDIO.wind * this.gust();
    const rate = 1 + WEATHER_AUDIO.rainWobble * Math.sin(this.t * 0.00023);
    const s = this.sent;
    // A gain of 0 is always sent (it stops the loop); otherwise only real moves.
    if ((rain === 0 && s.rain !== 0) || Math.abs(rain - s.rain) > STEP || (rain > 0 && Math.abs(rate - s.rate) > STEP / 4)) {
      this.sink.setLoop('weather_rain', rain, rate);
      s.rain = rain;
      s.rate = rate;
    }
    if ((wind === 0 && s.wind !== 0) || Math.abs(wind - s.wind) > STEP) {
      this.sink.setLoop('weather_wind', wind);
      s.wind = wind;
    }
  }
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

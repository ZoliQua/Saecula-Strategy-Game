import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import { WeatherAudio } from '../../audio/WeatherAudio';
import { WeatherFxSystem, type AmbientLight } from '../../ecs/systems/WeatherFxSystem';
import type { GameSetupConfig } from '../../game/GameSetupConfig';
import type { SeasonState } from '../../game/seasons';
import type { Weather, WeatherState } from '../../game/weather';
import type { SeasonTarget } from '../../map/seasonTarget';
import { sameChip, seasonChipOf } from '../../ui/panels/SeasonChip';
import { uiStore } from '../../ui/store';
import { SeasonDirector, seasonPortFor } from './SeasonDirector';

/**
 * A match's seasons and weather (M37), wired in one place for GameScene:
 * the SeasonDirector (colour grade, roof snow) and, through its onWeather,
 * the weather effects, the light dimming, the rain and wind sound and the
 * HUD chip. All of it runs on the match clock; it tears itself down when
 * the scene shuts down.
 */
export class MatchWeather {
  readonly director: SeasonDirector;
  private readonly fx: WeatherFxSystem;
  private published: ReturnType<typeof seasonChipOf> | null = null;
  private second = -1;

  constructor(
    scene: Phaser.Scene,
    target: SeasonTarget & { seasonReady(): boolean; readonly width: number; readonly height: number },
    light: AmbientLight,
    setSnow: (amount: number) => void,
    setup: Pick<GameSetupConfig, 'season' | 'seed'>,
    onClimate?: (w: WeatherState, s: SeasonState) => void,
  ) {
    this.fx = new WeatherFxSystem(scene, target, setup.seed, light, new WeatherAudio(audio()));
    // onWeather fires only on a change or a fade step: the subscribers stay cheap.
    this.director = new SeasonDirector(
      seasonPortFor(target, target.seasonReady(), setSnow, (w, s) => {
        this.fx.setWeather(w, s);
        onClimate?.(w, s);
      }),
      setup,
    );
    // Pause menu, game over and a lost context all pause the scene: the weather goes quiet with it.
    const onPause = () => this.fx.setPaused(true);
    const onResume = () => this.fx.setPaused(false);
    scene.events.on(Phaser.Scenes.Events.PAUSE, onPause);
    scene.events.on(Phaser.Scenes.Events.RESUME, onResume);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.PAUSE, onPause);
      scene.events.off(Phaser.Scenes.Events.RESUME, onResume);
      this.destroy();
    });
  }

  /**
   * Per frame, after the clock moved: the season look and the weather
   * effects at game time `gameMs`; once per game second the HUD chip.
   */
  update(realMs: number, gameMs: number): void {
    this.director.apply(gameMs);
    this.fx.update(realMs, gameMs);
    const second = Math.floor(gameMs / 1000);
    if (second === this.second) return;
    this.second = second;
    this.publishChip();
  }

  /** The HUD chip, written only when its text changes. */
  private publishChip(): void {
    const chip = seasonChipOf(this.director.season, this.director.weather);
    if (sameChip(chip, this.published)) return;
    this.published = chip;
    uiStore.getState().setSeasonChip(chip);
  }

  /** Dev only (window.__weather): force a weather, or null for the seeded schedule. */
  forceWeather(w: Weather | null): void {
    this.director.forceWeather(w);
  }

  destroy(): void {
    this.fx.destroy();
    uiStore.getState().setSeasonChip(null);
  }
}

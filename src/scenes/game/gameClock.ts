import { SPEED_CHOICES, type GameSpeed } from '../../game/GameSetupConfig';


/**
 * The game-time delta of one frame (M16): real frame time scaled by the
 * match's chosen speed and the dev-only time scale. Camera, audio and
 * cosmetic animation stay on real time and never use this.
 */
export function gameDelta(realDelta: number, speed: number, devScale: number): number {
  return realDelta * speed * devScale;
}

/**
 * The match speed after `current` (M31): the next of GAME_SPEEDS, wrapping
 * to the first; an unknown speed starts over at the first.
 */
export function nextSpeed(current: number): GameSpeed {
  const i = SPEED_CHOICES.indexOf(current as GameSpeed);
  return SPEED_CHOICES[(i + 1) % SPEED_CHOICES.length] ?? 1;
}

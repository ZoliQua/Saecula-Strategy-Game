import { WIND } from '../../../config/visual';
import { windDirection, type WindDir } from '../../../game/wind';

/** Wind the sway vertex shader and the flag cloths use while rendering a scene (M40, M41). */
export interface SceneWind {
  strength: number;
  dir: WindDir;
}

/** Keyed by scene object; Phaser-free so render helpers stay testable without a browser. */
const windByScene = new WeakMap<object, SceneWind>();
/** Scenes without a set wind (the main-menu diorama) keep today's gentle clear-weather sway. */
export const DEFAULT_WIND: SceneWind = { strength: WIND.strength.clear, dir: windDirection(0) };

/** Sets the wind strength and direction the sway uses while rendering `scene` (M40). */
export function setSceneWind(scene: object, wind: SceneWind): void {
  windByScene.set(scene, { strength: wind.strength, dir: { x: wind.dir.x, y: wind.dir.y } });
}

/** Drops the scene's wind: the sway falls back to the default (clear weather, seed-0 direction). */
export function clearSceneWind(scene: object): void {
  windByScene.delete(scene);
}

/** The scene's wind, or DEFAULT_WIND when none was set (M41). */
export function sceneWind(scene: object): SceneWind {
  return windByScene.get(scene) ?? DEFAULT_WIND;
}

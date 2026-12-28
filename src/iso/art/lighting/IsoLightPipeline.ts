import Phaser from 'phaser';
import { WIND } from '../../../config/visual';
import type { SeasonGrade } from '../../../game/seasonGrade';
import { windDirection, wrapTime, type WindDir } from '../../../game/wind';
import { buildIsoLightFrag } from './isoLightFrag';
import { buildIsoLightVert } from './isoLightVert';
import { seasonPipelinesActive } from './seasonGate';
import type { Vec3 } from './viewSpace';

/** Pipeline key world sprites use (see lit()). */
export const ISO_LIGHT_PIPELINE = 'IsoLight2D';
/** Season variant for the baked terrain (M37; only while the grade is not summer). */
export const SEASON_LIGHT_PIPELINE = 'IsoLightSeason';
/** Season variant for trees and bushes (autumn patches, bare crowns, snow on tiers). */
export const SEASON_FOLIAGE_PIPELINE = 'IsoLightSeasonFoliage';

interface SunUniforms {
  dir: Vec3;
  color: Vec3;
}

const sunByScene = new WeakMap<Phaser.Scene, SunUniforms>();

/** Sets the sun the pipeline uses while rendering `scene`. */
export function setSceneSun(scene: Phaser.Scene, dir: Vec3, color: Vec3): void {
  sunByScene.set(scene, { dir, color });
}

const seasonByScene = new WeakMap<Phaser.Scene, SeasonGrade>();

/** Sets the season grade the season pipelines use while rendering `scene` (M37). */
export function setSceneSeason(scene: Phaser.Scene, grade: SeasonGrade): void {
  seasonByScene.set(scene, { ...grade });
}

/** Wind the sway vertex shader uses while rendering a scene (M40). */
export interface SceneWind {
  strength: number;
  dir: WindDir;
}

const windByScene = new WeakMap<Phaser.Scene, SceneWind>();
const windClockByScene = new WeakMap<Phaser.Scene, number>();
/** Scenes without a set wind (the main-menu diorama) keep today's gentle clear-weather sway. */
const DEFAULT_WIND: SceneWind = { strength: WIND.strength.clear, dir: windDirection(0) };

/** Sets the wind strength and direction the sway uses while rendering `scene` (M40). */
export function setSceneWind(scene: Phaser.Scene, wind: SceneWind): void {
  windByScene.set(scene, { strength: wind.strength, dir: { x: wind.dir.x, y: wind.dir.y } });
}

/** Drops the scene's wind: the sway falls back to the default (clear weather, seed-0 direction). */
export function clearSceneWind(scene: Phaser.Scene): void {
  windByScene.delete(scene);
}

/** Sets the sway clock (real ms) of `scene`, wrapped seamlessly to `WIND.sway.wrapSec`. */
export function setSceneWindClock(scene: Phaser.Scene, timeMs: number): void {
  windClockByScene.set(scene, wrapTime(timeMs));
}

/** True for the lit pipelines whose vertex shader decodes sway tags (not Phaser's MultiPipeline). */
export function isSwayPipeline(p: unknown): p is IsoLightPipeline {
  return p instanceof IsoLightPipeline;
}

/** Camera top-left in world px, for the gust's world position. Created lazily: some tests stub Phaser. */
let viewOrigin: Phaser.Math.Vector2 | null = null;

/** Rotations below this are ignored for normals (tree sway) to keep batches. */
const ROTATION_EPS = 0.12;

export class IsoLightPipeline extends Phaser.Renderer.WebGL.Pipelines.LightPipeline {
  private flip = 1;
  private normalKey = '';

  /** Phaser's PipelineManager constructs config pipelines with the Game. */
  constructor(game: Phaser.Game, fragShader: string = buildIsoLightFrag(false), name: string = ISO_LIGHT_PIPELINE) {
    super({ game, fragShader, vertShader: buildIsoLightVert(), name });
  }

  override onRender(scene: Phaser.Scene, camera: Phaser.Cameras.Scene2D.Camera): void {
    super.onRender(scene, camera);
    const sun = sunByScene.get(scene);
    const d = sun?.dir ?? [0, 0.866, 0.5];
    const c = sun?.color ?? [0, 0, 0];
    this.set3f('uSunDir', d[0], d[1], d[2]);
    this.set3f('uSunColor', c[0], c[1], c[2]);
    const wind = windByScene.get(scene) ?? DEFAULT_WIND;
    this.set4f('uWind', windClockByScene.get(scene) ?? 0, wind.strength, wind.dir.x, wind.dir.y);
    viewOrigin ??= new Phaser.Math.Vector2();
    camera.getWorldPoint(0, 0, viewOrigin);
    const zoom = camera.zoom > 0 ? camera.zoom : 1;
    this.set4f('uWindView', viewOrigin.x, viewOrigin.y, 1 / zoom, zoom);
    this.normalKey = '';
  }

  override setGameObject(gameObject: Phaser.GameObjects.GameObject, frame?: Phaser.Textures.Frame): number {
    this.flip = (gameObject as Partial<Phaser.GameObjects.Components.Flip>).flipX ? -1 : 1;
    return super.setGameObject(gameObject, frame);
  }

  /** Same as Light2D but folds horizontal flip into the normal matrix. */
  override setNormalMapRotation(rotation: number): void {
    const rot = Math.abs(rotation) < ROTATION_EPS ? 0 : rotation;
    const key = `${rot}|${this.flip}`;
    if (key === this.normalKey && this.vertexCount > 0) return;
    if (this.vertexCount > 0) this.flush();
    // Field exists on Phaser's LightPipeline but is missing from its typings.
    const m = (this as unknown as { inverseRotationMatrix: Float32Array }).inverseRotationMatrix;
    const c = Math.cos(-rot);
    const s = Math.sin(-rot);
    m[0] = c * this.flip;
    m[1] = s * this.flip;
    m[3] = -s;
    m[4] = c;
    this.setMatrix3fv('uInverseRotationMatrix', false, m);
    this.normalKey = key;
  }
}

/** The point at the canvas' bottom-left corner in world px (gl_FragCoord origin), for world-space noise. */
let origin: Phaser.Math.Vector2 | null = null;

/**
 * IsoLight2D plus the season colour grade (M37) on the baked terrain:
 * greens freshen (spring), dry (autumn) and go under snow (winter). Only
 * used while the grade is not the summer identity, so summer stays the
 * plain pipeline pixel for pixel.
 */
export class SeasonLightPipeline extends IsoLightPipeline {
  constructor(game: Phaser.Game, foliage = false) {
    super(game, buildIsoLightFrag(true, foliage), foliage ? SEASON_FOLIAGE_PIPELINE : SEASON_LIGHT_PIPELINE);
  }

  override onRender(scene: Phaser.Scene, camera: Phaser.Cameras.Scene2D.Camera): void {
    // Nothing draws with this pipeline (summer, menus): skip the light cull and uniform upload.
    if (!seasonPipelinesActive(scene)) return;
    super.onRender(scene, camera);
    const g = seasonByScene.get(scene);
    this.set4f('uSeason', g?.greenToAutumn ?? 0, g?.greenBoost ?? 0, g?.snow ?? 0, g?.bare ?? 0);
    // Created lazily: some tests stub Phaser at import time.
    origin ??= new Phaser.Math.Vector2();
    camera.getWorldPoint(0, this.renderer.height, origin);
    this.set2f('uScroll', origin.x, origin.y);
  }
}

/** The tree and bush variant (Phaser constructs config pipelines with the Game only). */
export class SeasonFoliagePipeline extends SeasonLightPipeline {
  constructor(game: Phaser.Game) {
    super(game, true);
  }
}


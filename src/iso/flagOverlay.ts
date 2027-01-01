import type Phaser from 'phaser';
import { FLAGS } from '../config/visual';
import { advanceWave, flagOffset, flagPose } from '../game/flagWave';
import { gust } from '../game/wind';
import { ART_SCALE } from './art/canvas';
import { flagFrame } from './art/flagArt';
import { lit } from './art/lighting/LightManager';
import type { FlagAnchor } from './art/lighting/normalLayer';
import { sceneWind, type SceneWind } from './art/lighting/sceneWind';

/** What a cloth reads of the building sprite it flies on. */
export interface SpriteLike {
  readonly x: number;
  readonly y: number;
  readonly flipX: boolean;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly depth: number;
  readonly alpha: number;
}

/** The scene's shared flag clock this frame. */
export interface FlagClock {
  readonly wave: number;
  readonly tSec: number;
  readonly wind: SceneWind;
}

interface Clock {
  wave: number;
  tSec: number;
  wind: SceneWind;
}

/** One clock object per scene, updated in place (no allocation per pose). */
const clocks = new WeakMap<object, Clock>();

function clockOf(scene: object): Clock {
  let c = clocks.get(scene);
  if (!c) clocks.set(scene, (c = { wave: 0, tSec: 0, wind: sceneWind(scene) }));
  return c;
}

/**
 * Advances the scene's flag clock (once per frame, real ms): the wave phase
 * is an accumulator, so a changing wind never makes the cloths jump; a long
 * step (tab switch) counts as FLAGS.maxStepMs.
 */
export function tickFlagClock(scene: object, realDtMs: number): void {
  const c = clockOf(scene);
  const dt = Math.min(FLAGS.maxStepMs, Math.max(0, Number.isFinite(realDtMs) ? realDtMs : 0));
  const { strength } = sceneWind(scene);
  c.wave = advanceWave(c.wave, dt, strength, 1);
  c.tSec += dt / 1000;
}

/**
 * The scene's flag clock (wave 0 before the first tick) and its current wind.
 * The same object is returned (and updated) every call: read it, don't keep it.
 */
export function flagClock(scene: object): FlagClock {
  const c = clockOf(scene);
  c.wind = sceneWind(scene);
  return c;
}

type Image = Phaser.GameObjects.Image;
type Mode = 'hidden' | 'still' | 'waving';

interface Entry {
  readonly sprite: SpriteLike;
  readonly anchors: readonly FlagAnchor[];
  readonly images: Image[];
  mode: Mode;
  /** Sprite state the still pose was made from (a moved, re-sorted or faded sprite re-poses it). */
  sx: number;
  sy: number;
  sDepth: number;
  sAlpha: number;
  sScaleX: number;
  sScaleY: number;
  sFlip: boolean;
}

/** True when the still pose of `e` was made from the sprite's current state. */
function stillFits(e: Entry, s: SpriteLike): boolean {
  return (
    e.sx === s.x && e.sy === s.y && e.sDepth === s.depth && e.sAlpha === s.alpha && e.sScaleX === s.scaleX && e.sScaleY === s.scaleY && e.sFlip === s.flipX
  );
}

function stamp(e: Entry, s: SpriteLike): void {
  e.sx = s.x;
  e.sy = s.y;
  e.sDepth = s.depth;
  e.sAlpha = s.alpha;
  e.sScaleX = s.scaleX;
  e.sScaleY = s.scaleY;
  e.sFlip = s.flipX;
}

/**
 * Waving team cloths on a scene's building sprites (M41): one pooled, lit,
 * tinted image of the cloth strip per flag anchor, posed every frame from
 * the scene's flag clock and wind. Render proxies only.
 */
export class FlagOverlay {
  private readonly entries = new Map<object, Entry>();
  private readonly free: Image[] = [];
  private readonly all: Image[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  /** Puts a cloth at each anchor of `sprite` (replacing what `owner` had). */
  attach(owner: object, sprite: SpriteLike, anchors: readonly FlagAnchor[], color: number): void {
    this.detach(owner);
    const images = anchors.map(() => this.acquire().setTint(color).setOrigin(FLAGS.origin.x, FLAGS.origin.y).setVisible(false));
    this.entries.set(owner, { sprite, anchors, images, mode: 'hidden', sx: NaN, sy: NaN, sDepth: NaN, sAlpha: NaN, sScaleX: NaN, sScaleY: NaN, sFlip: false });
  }

  /** Shows or hides `owner`'s cloths; `waving` false holds them on frame 0 (posed again only when the sprite moved or changed depth, alpha or scale). */
  pose(owner: object, show: boolean, waving: boolean): void {
    const e = this.entries.get(owner);
    if (!e) return;
    if (!show) {
      if (e.mode !== 'hidden') for (const img of e.images) img.setVisible(false);
      e.mode = 'hidden';
      return;
    }
    const s = e.sprite;
    if (!waving && e.mode === 'still' && stillFits(e, s)) return;
    stamp(e, s);
    const { wave, tSec, wind } = flagClock(this.scene);
    const kx = Math.abs(s.scaleX) * ART_SCALE;
    const ky = s.scaleY * ART_SCALE;
    const flip = s.flipX ? -1 : 1;
    for (let i = 0; i < e.anchors.length; i++) {
      const a = e.anchors[i];
      const img = e.images[i];
      if (!a || !img) continue;
      const x = s.x + a.dx * kx * flip;
      const y = s.y + a.dy * ky;
      const pose = waving
        ? flagPose(wave, flagOffset(x, y), wind.dir, wind.strength, gust(x, y, tSec, wind.dir, wind.strength))
        : flagPose(0, 0, wind.dir, 0, 1);
      img
        .setPosition(x, y)
        .setFrame(flagFrame(a.big ? 0 : 1, pose.frame))
        .setScale(pose.scaleX / ART_SCALE, 1 / ART_SCALE)
        .setRotation(pose.rotation)
        .setDepth(s.depth + FLAGS.depth)
        .setAlpha(s.alpha)
        .setVisible(true);
    }
    e.mode = waving ? 'waving' : 'still';
  }

  /** Poses every attached cloth (the menu diorama and the showcase: all shown, all waving). */
  poseAll(waving = true): void {
    for (const owner of this.entries.keys()) this.pose(owner, true, waving);
  }

  /** Returns `owner`'s cloths to the pool. */
  detach(owner: object): void {
    const e = this.entries.get(owner);
    if (!e) return;
    for (const img of e.images) {
      img.setVisible(false).setActive(false);
      this.free.push(img);
    }
    this.entries.delete(owner);
  }

  /** Number of anchors `owner` flies cloths at (0 when not attached). */
  anchorsOf(owner: object): number {
    return this.entries.get(owner)?.anchors.length ?? 0;
  }

  /** Cloths shown, and how many of them wave. */
  count(): { shown: number; waving: number } {
    let shown = 0;
    let waving = 0;
    for (const e of this.entries.values()) {
      if (e.mode === 'hidden') continue;
      shown += e.images.length;
      if (e.mode === 'waving') waving += e.images.length;
    }
    return { shown, waving };
  }

  destroy(): void {
    for (const img of this.all) img.destroy();
    this.all.length = 0;
    this.free.length = 0;
    this.entries.clear();
  }

  private acquire(): Image {
    let img = this.free.pop();
    if (!img) {
      img = lit(this.scene.add.image(0, 0, FLAGS.key, flagFrame(0, 0)));
      this.all.push(img);
    }
    return img.setActive(true);
  }
}

import type Phaser from 'phaser';
import { FISH_JUMP } from '../../../config/visualWildlife';
import { FishJumpPlanner, jumpPose } from '../../../game/fishJump';
import { visibleAt } from '../../../game/birds';
import { tileToScreen, type TileCoord } from '../../../iso/coordinates';
import { ART_SCALE } from '../../../iso/art/canvas';
import { WILDLIFE_KEYS } from '../../../iso/art/wildlifeArt';
import { lit } from '../../../iso/art/lighting/LightManager';
import type { FogLike } from './wildlifeView';

/** Jumps shown at once; a new one waits for a free slot. */
const MAX_JUMPS = 3;
/** World px the fish travels sideways during the leap. */
const TRAVEL_PX = 9;
/** World px the drops fly out from the splash point. */
const DROP_REACH_PX = 7;
const DROP_LIFT_PX = 5;

interface Jump {
  tile: TileCoord;
  ageMs: number;
  /** Leap direction: +1 to the right, −1 to the left. */
  dir: number;
  /** Offset inside the tile (px), so jumps on the same school do not stack. */
  ox: number;
  oy: number;
  /** Angle (radians) of the first drop, so splashes do not all look alike. */
  dropPhase: number;
  readonly fish: Phaser.GameObjects.Image;
  readonly ring: Phaser.GameObjects.Image;
  readonly drops: Phaser.GameObjects.Image[];
  live: boolean;
}

/** A small deterministic hash of a tile and a counter (offsets and direction, no Math.random). */
function hash(tx: number, ty: number, n: number): number {
  let h = (tx * 73856093) ^ (ty * 19349663) ^ (n * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Fish jumping out of seen fish schools (M38): the arc, the ripple ring
 * from the splash-down and a few drops, drawn on the water at the tile's
 * depth. Advances on game time; at most MAX_JUMPS at once, pooled.
 */
export class FishJumpLayer {
  private readonly planner: FishJumpPlanner;
  private readonly jumps: Jump[] = [];
  private count = 0;

  constructor(scene: Phaser.Scene, seed: number) {
    this.planner = new FishJumpPlanner(seed);
    for (let i = 0; i < MAX_JUMPS; i++) {
      // On the water: lit like it, so a night jump is not a bright spot.
      // Painted at ART_SCALE, shown at world size.
      const img = (key: string) => lit(scene.add.image(0, 0, key)).setScale(1 / ART_SCALE).setVisible(false);
      this.jumps.push({
        tile: { tx: 0, ty: 0 },
        ageMs: 0,
        dir: 1,
        ox: 0,
        oy: 0,
        dropPhase: 0,
        fish: img(WILDLIFE_KEYS.fish),
        ring: img(WILDLIFE_KEYS.ring),
        drops: Array.from({ length: FISH_JUMP.drops }, () => img(WILDLIFE_KEYS.drop)),
        live: false,
      });
    }
  }

  /** Jumps playing now. */
  get active(): number {
    return this.jumps.filter((j) => j.live).length;
  }

  update(gameMs: number, candidates: readonly TileCoord[], fog: FogLike): void {
    const tile = this.planner.update(gameMs, candidates);
    if (tile) this.start(tile);
    for (const j of this.jumps) {
      if (!j.live) continue;
      j.ageMs += gameMs;
      const pose = jumpPose(j.ageMs);
      if (!pose || !visibleAt(fog, j.tile.tx, j.tile.ty)) {
        if (!pose) j.live = false;
        this.hide(j);
        continue;
      }
      const s = tileToScreen(j.tile);
      const depth = j.tile.tx + j.tile.ty + 0.25;
      const u = Math.min(1, j.ageMs / FISH_JUMP.durationMs);
      const x0 = s.sx + j.ox - (j.dir * TRAVEL_PX) / 2;
      const y0 = s.sy + j.oy;
      const landX = x0 + j.dir * TRAVEL_PX;
      const inAir = pose.lift > 0.2;
      j.fish
        .setVisible(inAir)
        .setPosition(x0 + j.dir * TRAVEL_PX * u, y0 - pose.lift)
        .setFlipX(j.dir < 0)
        .setRotation(-pose.tilt * j.dir)
        .setDepth(depth + 0.01);
      j.ring.setVisible(pose.ringAlpha > 0).setPosition(landX, y0).setScale(pose.ringScale / ART_SCALE).setAlpha(pose.ringAlpha * 0.85).setDepth(depth);
      j.drops.forEach((d, i) => {
        const show = pose.dropT > 0 && pose.dropT < 1;
        d.setVisible(show);
        if (!show) return;
        const ang = (i / j.drops.length) * Math.PI * 2 + j.dropPhase;
        d.setPosition(landX + Math.cos(ang) * DROP_REACH_PX * pose.dropT, y0 + Math.sin(ang) * DROP_REACH_PX * 0.5 * pose.dropT - Math.sin(pose.dropT * Math.PI) * DROP_LIFT_PX)
          .setAlpha(1 - pose.dropT)
          .setScale(0.8 / ART_SCALE)
          .setDepth(depth + 0.02);
      });
    }
  }

  private start(tile: TileCoord): void {
    const j = this.jumps.find((x) => !x.live);
    if (!j) return;
    const n = this.count++;
    j.tile = tile;
    j.ageMs = 0;
    j.dir = hash(tile.tx, tile.ty, n) < 0.5 ? -1 : 1;
    j.ox = (hash(tile.ty, tile.tx, n + 1) - 0.5) * 20;
    j.oy = (hash(tile.tx + 1, tile.ty, n + 2) - 0.5) * 8;
    j.dropPhase = hash(tile.ty + 1, tile.tx, n + 3) * Math.PI * 2;
    j.live = true;
  }

  private hide(j: Jump): void {
    j.fish.setVisible(false);
    j.ring.setVisible(false);
    for (const d of j.drops) d.setVisible(false);
  }

  /** Every jump stopped and hidden (the display toggle). */
  clear(): void {
    for (const j of this.jumps) {
      j.live = false;
      this.hide(j);
    }
  }

  destroy(): void {
    for (const j of this.jumps) for (const o of [j.fish, j.ring, ...j.drops]) o.destroy();
    this.jumps.length = 0;
  }
}

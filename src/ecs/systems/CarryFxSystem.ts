import Phaser from 'phaser';
import { LOADS, REMAINS } from '../../config/visualCarry';
import { visibleAt } from '../../game/birds';
import { foodSourceOf, type FoodSource } from '../../game/loads';
import { playerColor } from '../../game/Player';
import { ART_SCALE } from '../../iso/art/canvas';
import { lit } from '../../iso/art/lighting/LightManager';
import { generateLoadArt, loadArtBytes } from '../../iso/art/loadArt';
import { liveView } from '../../iso/liveView';
import { markNoTextureHold } from '../../iso/textureHold';
import type { Entity } from '../components';
import type { EcsWorld } from '../world';
import { corpseFrom, loadLook, type Corpse } from './carry/carryView';
import { LoadLayer } from './carry/LoadLayer';
import { RemainsLayer } from './carry/RemainsLayer';
import { inView, type FogLike } from './wildlife/wildlifeView';

/** Dev stats (window.__remains('stats')). */
export interface CarryStats {
  /** Loads shown now. */
  loads: number;
  /** Corpses lying now (solid and fading). */
  remains: number;
  /** Corpses fading now. */
  fading: number;
  /** Bytes of the M42 textures (the load strip and its normal map). */
  bytes: number;
  /** The dev switch. */
  on: boolean;
}

/** Game ms between two rebuilds of the node id → is-farm map. */
const NODE_SCAN_MS = 500;

/**
 * Visible weight and the fallen (M42), render only: a villager's log bundle,
 * gold sack or basket and a fishing boat's catch, and the remains a fallen
 * land unit leaves. The load follows the unit's drawn body frame
 * (RenderSystem and UnitXRay have placed it this frame), so it shows and
 * hides with the body (fog, cargo, shelter, fade). A corpse is captured the
 * first frame the dying body shows its last fall frame, lies for
 * `REMAINS.lifeMs` of game time, then fades; it shows only on tiles the
 * viewer sees now and near the view, and never keeps its sheet alive (the
 * sheet's removal destroys it). Reads the world; never writes it, never
 * touches the game RNG.
 */
export class CarryFxSystem {
  private loads: LoadLayer | null = null;
  private remains: RemainsLayer | null = null;
  /** Dying units already turned into corpses (one each). */
  private fallen = new WeakSet<Entity>();
  /** Per corpse, whether its tile was visible at the last fog re-check. */
  private seen = new WeakMap<Corpse, boolean>();
  private fogMs = 0;
  // Re-registering a sheet (replaceCanvasTexture fires REMOVE) would wipe its corpses; today sheets register only on first use.
  private readonly onTextureRemoved = (key: string): void => void this.remains?.dropTexture(key);
  private readonly nodes = new Map<number, boolean>();
  private lastFood = new WeakMap<Entity, FoodSource>();
  private gameMs = 0;
  private nodeMs = Infinity;
  private on = true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
    // The corpses read the fog; the loads follow the body's visibility.
    private readonly fog: FogLike,
  ) {}

  /** Dev only (window.__remains('off' | 'on')), for the perf baseline: off hides everything and skips all work. */
  setDevEnabled(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    if (!on) {
      this.loads?.clear();
      this.remains?.clear();
    }
  }

  update(gameDeltaMs: number): void {
    if (!this.on) return;
    if (!this.loads) {
      generateLoadArt(this.scene);
      this.loads = new LoadLayer(this.scene);
      this.remains = new RemainsLayer((key, frame) => {
        const img = lit(this.scene.add.image(0, 0, key, frame)).setScale(1 / ART_SCALE);
        markNoTextureHold(img);
        return img;
      });
      this.scene.textures.on(Phaser.Textures.Events.REMOVE, this.onTextureRemoved);
    }
    this.gameMs += gameDeltaMs;
    this.nodeMs += gameDeltaMs;
    if (this.nodeMs >= NODE_SCAN_MS) {
      this.nodeMs = 0;
      this.scanNodes();
    }
    const L = this.loads;
    L.beginFrame();
    for (const e of this.world.with('unit', 'gatherer')) {
      const g = e.gatherer;
      if (g.carrying <= 0 || g.carryingType === null) continue;
      const look = loadLook(e.unit.unitType, g, this.foodOf(e), e.sprite);
      if (look) L.show(e, look);
    }
    L.endFrame();
    this.updateRemains(this.remains!, gameDeltaMs);
  }

  private updateRemains(R: RemainsLayer, gameDeltaMs: number): void {
    for (const e of this.world.with('unit', 'dying', 'position')) {
      if (this.fallen.has(e)) continue;
      const c = corpseFrom(e, e.sprite, this.fog, playerColor(e.owner?.playerId ?? 1));
      if (!c) continue;
      this.fallen.add(e);
      this.seen.set(c, true);
      R.spawn(c, this.gameMs);
    }
    this.fogMs += gameDeltaMs;
    const recheck = this.fogMs >= REMAINS.fogRecheckMs;
    if (recheck) this.fogMs = 0;
    const view = liveView(this.scene.cameras.main);
    R.update(this.gameMs, (c) => {
      let seen = this.seen.get(c);
      if (recheck || seen === undefined) {
        seen = visibleAt(this.fog, c.tile.tx, c.tile.ty);
        this.seen.set(c, seen);
      }
      return seen && inView(view, c.x, c.y, REMAINS.viewMarginPx);
    });
  }

  private foodOf(e: Entity): FoodSource {
    const g = e.gatherer;
    if (!g || g.carryingType !== 'food') return this.lastFood.get(e) ?? 'berries';
    const id = g.targetNodeId;
    const food = foodSourceOf(id === undefined ? undefined : this.nodes.get(id), this.lastFood.get(e));
    this.lastFood.set(e, food);
    return food;
  }

  private scanNodes(): void {
    this.nodes.clear();
    for (const n of this.world.with('resourceNode')) {
      if (n.id === undefined || n.resourceNode.type !== 'food') continue;
      this.nodes.set(n.id, n.building?.type === 'farm');
    }
  }

  /** Dev (window.__remains('stats')). */
  stats(): CarryStats {
    return {
      loads: this.loads?.count ?? 0,
      remains: this.remains?.size ?? 0,
      fading: this.remains?.fading ?? 0,
      bytes: this.scene.textures.exists(LOADS.key) ? loadArtBytes() : 0,
      on: this.on,
    };
  }

  destroy(): void {
    this.scene.textures.off(Phaser.Textures.Events.REMOVE, this.onTextureRemoved);
    this.remains?.clear();
    this.remains = null;
    this.fallen = new WeakSet();
    this.seen = new WeakMap();
    this.loads?.destroy();
    this.loads = null;
    this.nodes.clear();
    this.lastFood = new WeakMap();
  }
}

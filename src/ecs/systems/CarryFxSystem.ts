import type Phaser from 'phaser';
import { LOADS } from '../../config/visualCarry';
import { foodSourceOf, type FoodSource } from '../../game/loads';
import { generateLoadArt, loadArtBytes } from '../../iso/art/loadArt';
import type { Entity } from '../components';
import type { EcsWorld } from '../world';
import { loadLook } from './carry/carryView';
import { LoadLayer } from './carry/LoadLayer';
import type { FogLike } from './wildlife/wildlifeView';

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
 * Visible weight (M42), render only: a villager's log bundle, gold sack or
 * basket and a fishing boat's catch. The load follows the unit's drawn body
 * frame (RenderSystem and UnitXRay have placed it this frame), so it shows and
 * hides with the body (fog, cargo, shelter, fade). Reads the world; never
 * writes it, never touches the game RNG.
 */
export class CarryFxSystem {
  private loads: LoadLayer | null = null;
  private readonly nodes = new Map<number, boolean>();
  private lastFood = new WeakMap<Entity, FoodSource>();
  private gameMs = 0;
  private nodeMs = Infinity;
  private on = true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: EcsWorld,
    // The corpses (M42 Task 4) read the fog; the loads follow the body's visibility.
    readonly fog: FogLike,
  ) {}

  /** Dev only (window.__remains('off' | 'on')), for the perf baseline: off hides everything and skips all work. */
  setDevEnabled(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    if (!on) this.loads?.clear();
  }

  update(gameDeltaMs: number): void {
    if (!this.on) return;
    if (!this.loads) {
      generateLoadArt(this.scene);
      this.loads = new LoadLayer(this.scene);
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
    return { loads: this.loads?.count ?? 0, remains: 0, fading: 0, bytes: this.scene.textures.exists(LOADS.key) ? loadArtBytes() : 0, on: this.on };
  }

  destroy(): void {
    this.loads?.destroy();
    this.loads = null;
    this.nodes.clear();
    this.lastFood = new WeakMap();
  }
}

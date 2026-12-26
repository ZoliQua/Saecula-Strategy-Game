import type Phaser from 'phaser';
import type { TileCoord } from '../iso/coordinates';
import type {
  AgeId,
  BuildingType,
  CivId,
  TechId,
  Direction,
  ProjectileKind,
  Resources,
  ResourceType,
  UnitType,
} from '../types';

/**
 * All ECS components. Miniplex entities are plain objects with any
 * subset of these optional fields — the archetype factories and
 * systems assert the shape they need.
 *
 * Components are data-only (no methods). Behaviour lives in systems
 * under src/ecs/systems.
 */

export interface UnitTag {
  readonly unitType: UnitType;
}

/** The work a sheltering villager goes back to on the all-clear (M36): its gather node, build site or repair target. */
export type ShelterResume = { kind: 'gather'; nodeId: number } | { kind: 'build'; siteId: number } | { kind: 'repair'; targetId: number };

/** A unit carried in a transport (M14): its id and components, never a sprite or a cargo of its own. */
export type CargoUnit = Omit<Entity, 'sprite' | 'cargo'>;

export interface Entity {
  id?: number;
  position?: TileCoord;
  renderable?: {
    textureKey: string;
    frame?: string | number;
  };
  sprite?: Phaser.GameObjects.Sprite;
  unit?: UnitTag;
  health?: { current: number; max: number };
  selectable?: { selected: boolean };
  moveIntent?: { target: TileCoord };
  movable?: {
    /** Tiles per second. */
    speed: number;
    /** Remaining path (never includes the current `position`). */
    path: TileCoord[];
    /** 0..1 progress from current tile toward `path[0]`. */
    progress: number;
    facing: Direction;
  };
  resourceNode?: {
    type: ResourceType;
    amount: number;
    maxAmount: number;
    /** A fish school on the water (M14): only fishing boats work it. */
    sea?: boolean;
  };
  gatherer?: {
    /** Resource currently carried (null when empty). */
    carryingType: ResourceType | null;
    carrying: number;
    capacity: number;
    /** Per-second rate while standing next to a resource node. */
    gatherRate: number;
    /** Which resource node the villager is assigned to (entity id). */
    targetNodeId: number | undefined;
    /** Last-known drop-off building id (town center or camp). */
    dropoffId: number | undefined;
  };
  gatherIntent?: { nodeId: number };
  resourceDropoff?: {
    accepts: readonly ResourceType[];
  };
  building?: {
    type: BuildingType;
    footprint: { width: number; height: number };
    /** Art shows at least this age's style, whatever the owner's age (fortress preset stone walls). */
    minStyleAge?: AgeId;
    /** Game time (ms) the building last took damage (M18: no repair under fire); unset = never damaged by an attack. */
    damagedAtMs?: number;
  };
  underConstruction?: {
    /** Seconds of builder-effort required in total. */
    totalTime: number;
    /** Elapsed builder-effort so far. One builder adds 1s/s. */
    elapsed: number;
  };
  buildCommand?: { targetId: number };
  /**
   * A villager's repair order on a finished, damaged own or allied building
   * (M18, RepairSystem): `costCarry` the prepaid credit (resources paid for
   * HP not yet restored; lost when the repair stops), `hpCarry` the fractional HP restored but not yet applied
   * (building HP stays whole, as for healing).
   */
  repairIntent?: { targetId: number; costCarry: Resources; hpCarry: number };
  trainingQueue?: {
    entries: Array<{ unitType: UnitType; elapsed: number; totalTime: number }>;
    maxQueue: number;
  };
  /**
   * A trainer's rally point (M25, set by the human only): units it trains
   * walk there, or gather the node there if they can work it.
   */
  rallyPoint?: TileCoord;
  /**
   * The human's attack-move (M26, EngageSystem): the unit walks to `target`,
   * fighting what it meets on the way (enemy units first, then non-wall buildings).
   */
  attackMove?: { target: TileCoord };
  /** Shift-queued move waypoints (M26), walked in order once the current move ends. */
  waypoints?: TileCoord[];
  /**
   * A fight the unit picked itself (M26: self-defence or attack-move):
   * `anchor` is where it began, so a chase that drags it beyond the leash is dropped.
   */
  engage?: { anchor: TileCoord };
  /** The human fighter's stance (M27): how it fights for itself; absent = aggressive. Kept through orders. */
  stance?: 'defensive' | 'standGround';
  /** A patrol (M27): the unit attack-moves back and forth between the two tiles. */
  patrol?: { a: TileCoord; b: TileCoord };
  /** Sites a villager builds after its current one (M28): ids, oldest first; the human's Shift placements. */
  buildQueue?: number[];
  /**
   * A villager answering the town bell (M36): the own town centre it heads for
   * (or shelters in, kept in that building's cargo) and the work it resumes on
   * the all-clear (null: none, it stands idle).
   */
  shelter?: { buildingId: number; resume: ShelterResume | null };
  /** Research in progress on this building (one at a time). */
  research?: { techId: TechId; elapsed: number; totalTime: number };
  owner?: { playerId: number };
  populationCost?: { amount: number };
  attacker?: {
    /** Melee attack value (0 = none). Modifiable by techs. */
    meleeAtk: number;
    /** Pierce attack value (0 = none). Modifiable by techs. */
    pierceAtk: number;
    /** Extra melee damage vs the cavalry class (pikeman). */
    bonusVsCavalry: number;
    /** Tile range: 1 = melee, higher for ranged. */
    range: number;
    /** Milliseconds between attacks. */
    cooldownMs: number;
    /** Remaining cooldown (ms). 0 = ready to swing. */
    cooldownRemaining: number;
  };
  /** Damage reduction per attack type; lives on the entity so techs can raise it. */
  armor?: { melee: number; pierce: number };
  attackIntent?: {
    targetId: number;
    /** Set while breaching: the real target to go back to once the blocking building falls. */
    resumeTargetId?: number;
  };
  /** A land unit's order to board an own transport (M14). */
  boardIntent?: { transportId: number };
  /** A transport's order to put its cargo ashore near `target` (M14). */
  unloadIntent?: { target: TileCoord };
  /**
   * A transport's cargo (M14): the boarded units, whole, out of the world
   * (not drawn, not fighting, not healed) until they are put ashore; a town
   * centre's sheltering villagers (M36) the same way, until the all-clear.
   */
  cargo?: { units: CargoUnit[] };
  /** A monk's conversion order (M11): channel time so far, restarted when the target escapes. */
  convertIntent?: { targetId: number; elapsedMs: number };
  /**
   * A monk's state (M11): `rechargeMs` before it may convert again,
   * `healCarry` fractional HP not yet applied, `busy` while it heals or
   * channels (its work animation).
   */
  converter?: { rechargeMs: number; healCarry: number; busy: boolean };
  /**
   * A trader's home (M17): the market (cart) or dock (ship) it was trained
   * at, where its routes start. Dropped on conversion; a stale id simply
   * means the next route order picks the nearest own market / dock.
   */
  tradeHome?: { buildingId: number };
  /**
   * A trader's route (M17, TradeSystem): it shuttles between `homeId` and
   * `targetId`, heading to the target while `toTarget`, and earns gold on
   * an arrival when `armed`: the leg set out from the route's other end (a
   * fresh route from elsewhere first goes home unpaid). Removed when either
   * end is gone or no longer friendly, or the way is lost for good.
   */
  tradeRoute?: { homeId: number; targetId: number; toTarget: boolean; armed: boolean };
  /** A converted unit's original civ: it keeps that look under its new owner (M11). */
  originCiv?: { civ: CivId };
  dying?: { ttlMs: number };
  /**
   * The hill of King of the Hill (M19): an ownerless entity whose `position`
   * is the zone's centre. `heldMs` is each team's summed time on it,
   * `holderTeam` the team alone on it, `contested` when several are.
   */
  hill?: { heldMs: Record<number /* team */, number>; holderTeam: number | null; contested: boolean };
  /** A finished Wonder's victory clock (only while the match's victory mode includes the Wonder). */
  wonder?: { heldMs: number };
  fogEmitter?: { sightRange: number };
  /**
   * A shot in flight. Projectile entities have no `position`, `owner`
   * or `health`, so they are never selectable, never block pathing and
   * are invisible to every other system.
   */
  projectile?: {
    kind: ProjectileKind;
    /** Launch and impact points in fractional tile space. */
    from: { x: number; y: number };
    to: { x: number; y: number };
    elapsedMs: number;
    durationMs: number;
    /** Peak arc height in tiles. */
    arcHeight: number;
    /** Firing player (no friendly fire). */
    ownerId: number;
    /** Attack values copied at launch, so the shooter may die in flight. */
    payload: { meleeAtk: number; pierceAtk: number; bonusVsCavalry: number };
    /** Intended victim for single-target shots. */
    targetId: number;
    /** Splash radius in tiles; 0 = single target. */
    aoeRadius: number;
    /** Cosmetic: release height in screen px (tower tops); absent = the shooter's hands (SHOT_LOOK). */
    launchHeight?: number;
  };
}

import { z } from 'zod';
import { PERSONALITIES } from '../config/aiPersonality';
import { MARKET } from '../config/balance';
import { BUILD_QUEUE } from '../config/constants';
import type { Entity } from '../ecs/components';
import type { MatchStatsSnapshot } from '../stats/MatchStats';
import {
  DIFFICULTIES,
  MAP_SIZE_IDS,
  MAX_AI,
  MIN_AI,
  MODE_DEFAULTS,
  SPEED_CHOICES,
  START_RESOURCE_IDS,
  TREATY_MINUTES,
  VICTORY_MODES,
  type GameSetupConfig,
} from '../game/GameSetupConfig';
import { SCENARIO_IDS } from '../campaign/missions';
import { SEASON_SETTINGS } from '../game/seasons';
import { MAP_TEMPLATES } from '../map/generator';
import { DIRECTIONS, type BuildingType } from '../types';
import { AIPlayerStateSchema } from './aiSchema';
import {
  ageId,
  buildingType,
  civId,
  enumOf,
  footprint,
  int,
  num,
  numberOf,
  projectileKind,
  resourceType,
  techId,
  tile,
  unitType,
  type Assert,
  type Loose,
  type Exact,
} from './schemaKit';

/*
 * The versioned save format (CLAUDE.md §5.4, M6 Task 4). Every object
 * is strict: an unknown key is a corrupt save. Bump SCHEMA_VERSION (and
 * add a migration) for every gameplay-relevant change once a save has
 * shipped. v2 (M7): the match statistics (`stats`). v3 (M8): the unit-type enum gains the unique units.
 * v4 (M9): the setup's victory enum gains the time-victory modes.
 * v5 (M11): the monk and the monastery, and the monk components (convertIntent, converter, originCiv).
 * v6 (M12): the technology enum gains the ten M12 technologies.
 * v7 (M13): a campaign mission (setup.mission) and its objective state (campaign).
 * v8 (0.8.1): a Medium-family AI's given-up monk targets (strategy.monkAvoid).
 * v9 (M14): ships and the dock, fish-school terrain, transport cargo and orders.
 * v10 (M16): the setup's mode fields (allies, treatyMin, startResources, speed).
 * v11 (M17): the market building and each player's market prices (marketPrices); the trade
 *   cart and trade ship and their components (tradeHome, tradeRoute); the landmark building
 *   and each player's landmark carry (landmarkCarry).
 * v12 (M18): a villager's repair order (repairIntent), a building's last-damage game time
 * (building.damagedAtMs; absent = never damaged, as in every v11 save), each player's repair count and gathered-by-type
 * (stats repairsDone, gatheredBy, builtBy), and the tutorial scenario id (setup.mission 'tutorial').
 * v13 (M19): the setup's victory enum gains regicide and hill, the unit-type enum the king, and the
 *   ownerless hill entity its component (hill: each team's time, the holder, contested).
 * v14 (M20): the setup's mission enum gains the chapter-2 missions and the short scenarios.
 * v15 (M21): the civ enum gains polish and ottoman, the unit-type enum winged_hussar and janissary.
 * v16 (M24): the setup's mission enum gains the chapter-3 missions.
 * v17 (M25): a trainer's rally point (rallyPoint).
 * v18 (M26): the human's attack-move (attackMove), queued waypoints (waypoints) and self-picked fight (engage).
 * v19 (M27): a fighter's stance (stance) and patrol (patrol).
 * v20 (M28): a villager's queued building sites (buildQueue).
 * v21 (M36): a villager answering the town bell (shelter); a town centre's cargo holds the sheltering villagers.
 * v22 (M37): the setup's season (setup.season; older saves: 'summer').
 */

export const SCHEMA_VERSION = 22;

const nonNeg = num.nonnegative();
/** Record keys are player or team ids in decimal. */
const idKey = z.string().regex(/^[1-9]\d*$/);
const point = z.object({ x: num, y: num }).strict();
const attackValues = { meleeAtk: num, pierceAtk: num, bonusVsCavalry: num };

/** The component shapes every saved entity can have (a transport's cargo units too, M14). */
const COMPONENT_SHAPE = {
    position: tile.optional(),
    renderable: z.object({ textureKey: z.string(), frame: z.union([z.string(), num]).optional() }).strict().optional(),
    unit: z.object({ unitType }).strict().optional(),
    health: z.object({ current: num, max: num }).strict().optional(),
    selectable: z.object({ selected: z.boolean() }).strict().optional(),
    moveIntent: z.object({ target: tile }).strict().optional(),
    movable: z
      .object({ speed: num, path: z.array(tile), progress: num, facing: enumOf(DIRECTIONS) })
      .strict()
      .optional(),
    resourceNode: z.object({ type: resourceType, amount: num, maxAmount: num, sea: z.boolean().optional() }).strict().optional(),
    gatherer: z
      .object({
        carryingType: resourceType.nullable(),
        carrying: num,
        capacity: num,
        gatherRate: num,
        targetNodeId: int.optional(),
        dropoffId: int.optional(),
      })
      .strict()
      .optional(),
    gatherIntent: z.object({ nodeId: int }).strict().optional(),
    resourceDropoff: z.object({ accepts: z.array(resourceType).readonly() }).strict().optional(),
    building: z.object({ type: buildingType, footprint, minStyleAge: ageId.optional(), damagedAtMs: nonNeg.optional() }).strict().optional(),
    underConstruction: z.object({ totalTime: num, elapsed: num }).strict().optional(),
    buildCommand: z.object({ targetId: int }).strict().optional(),
    repairIntent: z
      .object({ targetId: int, costCarry: z.object({ food: nonNeg, wood: nonNeg, gold: nonNeg }).strict(), hpCarry: nonNeg })
      .strict()
      .optional(),
    trainingQueue: z
      .object({
        entries: z.array(z.object({ unitType, elapsed: num, totalTime: num }).strict()),
        maxQueue: int,
      })
      .strict()
      .optional(),
    rallyPoint: tile.optional(),
    attackMove: z.object({ target: tile }).strict().optional(),
    waypoints: z.array(tile).optional(),
    engage: z.object({ anchor: tile }).strict().optional(),
    stance: z.enum(['defensive', 'standGround']).optional(),
    patrol: z.object({ a: tile, b: tile }).strict().optional(),
    buildQueue: z.array(z.number().int().nonnegative()).max(BUILD_QUEUE.max).optional(),
    shelter: z
      .object({
        buildingId: int,
        resume: z
          .discriminatedUnion('kind', [
            z.object({ kind: z.literal('gather'), nodeId: int }).strict(),
            z.object({ kind: z.literal('build'), siteId: int }).strict(),
            z.object({ kind: z.literal('repair'), targetId: int }).strict(),
          ])
          .nullable(),
      })
      .strict()
      .optional(),
    research: z.object({ techId, elapsed: num, totalTime: num }).strict().optional(),
    owner: z.object({ playerId: int }).strict().optional(),
    populationCost: z.object({ amount: num }).strict().optional(),
    attacker: z
      .object({ ...attackValues, range: num, cooldownMs: num, cooldownRemaining: num })
      .strict()
      .optional(),
    armor: z.object({ melee: num, pierce: num }).strict().optional(),
    attackIntent: z.object({ targetId: int, resumeTargetId: int.optional() }).strict().optional(),
    convertIntent: z.object({ targetId: int, elapsedMs: nonNeg }).strict().optional(),
    converter: z.object({ rechargeMs: nonNeg, healCarry: nonNeg, busy: z.boolean() }).strict().optional(),
    originCiv: z.object({ civ: civId }).strict().optional(),
    tradeHome: z.object({ buildingId: int }).strict().optional(),
    tradeRoute: z.object({ homeId: int, targetId: int, toTarget: z.boolean(), armed: z.boolean() }).strict().optional(),
    dying: z.object({ ttlMs: num }).strict().optional(),
    wonder: z.object({ heldMs: nonNeg }).strict().optional(),
    hill: z
      .object({
        // JSON keys are strings; the component indexes the clocks by team number (a z.record key infers string).
        heldMs: z.record(idKey, nonNeg) as unknown as z.ZodType<Record<number, number>>,
        holderTeam: int.positive().nullable(),
        contested: z.boolean(),
      })
      .strict()
      .optional(),
    fogEmitter: z.object({ sightRange: num }).strict().optional(),
    projectile: z
      .object({
        kind: projectileKind,
        from: point,
        to: point,
        elapsedMs: num,
        durationMs: num,
        arcHeight: num,
        ownerId: int,
        payload: z.object(attackValues).strict(),
        targetId: int,
        aoeRadius: num,
        launchHeight: num.optional(),
      })
      .strict()
      .optional(),
    boardIntent: z.object({ transportId: int }).strict().optional(),
    unloadIntent: z.object({ target: tile }).strict().optional(),
};

/** A unit in a transport's cargo (M14): its id and components, never a cargo of its own. */
const CargoUnitSchema = z.object({ id: int.optional(), ...COMPONENT_SHAPE }).strict();

/** Every ECS component but `id` (kept beside it) and `sprite` (a render proxy, never saved). */
export const EntityComponentsSchema = z
  .object({ ...COMPONENT_SHAPE, cargo: z.object({ units: z.array(CargoUnitSchema) }).strict().optional() })
  .strict();

export type EntityComponents = z.infer<typeof EntityComponentsSchema>;

/** A new component (or field) without a schema entry, or a stale entry, fails `tsc` here. */
export type EntityComponentsSchemaCheck = Assert<Exact<EntityComponents, Loose<Omit<Entity, 'id' | 'sprite'>>>>;

export const GameSetupConfigSchema = z
  .object({
    template: enumOf(MAP_TEMPLATES),
    mapSize: enumOf(MAP_SIZE_IDS),
    aiCount: int.min(MIN_AI).max(MAX_AI),
    difficulty: enumOf(DIFFICULTIES),
    civ: civId,
    aiCivs: z.union([z.literal('mixed'), civId]),
    seed: int,
    victory: enumOf(VICTORY_MODES),
    mission: enumOf(SCENARIO_IDS).optional(),
    allies: int.min(0).max(MAX_AI - 1),
    treatyMin: numberOf(TREATY_MINUTES),
    startResources: enumOf(START_RESOURCE_IDS),
    speed: numberOf(SPEED_CHOICES),
    season: enumOf(SEASON_SETTINGS),
  })
  .strict();

/**
 * A setup stored before M16 (a match-log record): the mode fields may be
 * missing and read as today's defaults (before M37 the season, read as
 * 'summer'). Saves never use this: they get the fields from the v9 → v10 and
 * v21 → v22 migrations.
 */
export const StoredSetupSchema = GameSetupConfigSchema.extend({
  allies: GameSetupConfigSchema.shape.allies.default(MODE_DEFAULTS.allies),
  treatyMin: GameSetupConfigSchema.shape.treatyMin.default(MODE_DEFAULTS.treatyMin),
  startResources: GameSetupConfigSchema.shape.startResources.default(MODE_DEFAULTS.startResources),
  speed: GameSetupConfigSchema.shape.speed.default(MODE_DEFAULTS.speed),
  season: GameSetupConfigSchema.shape.season.default(MODE_DEFAULTS.season),
});

export type GameSetupConfigSchemaCheck = Assert<Exact<z.infer<typeof GameSetupConfigSchema>, GameSetupConfig>>;

const playerId = int.positive();

const marketPrice = num.min(MARKET.minPrice).max(MARKET.maxPrice);

const PlayerSchema = z
  .object({
    id: playerId,
    isHuman: z.boolean(),
    civ: civId,
    color: z.string().regex(/^#[0-9A-F]{6}$/),
    age: ageId,
    resources: z.object({ food: num, wood: num, gold: num }).strict(),
    /** Written per §5.4; recomputed from the entities on load. */
    population: z.object({ current: nonNeg, cap: nonNeg }).strict(),
    defeated: z.boolean(),
    researched: z.array(techId),
    gatherHandicap: num.positive(),
    /** Gold per MARKET.lot of food and wood (M17); always within the MARKET bounds. */
    marketPrices: z.object({ food: marketPrice, wood: marketPrice }).strict(),
    /** The landmark's carried fraction (M17): mint gold or sauna HP not yet whole, below 1. */
    landmarkCarry: nonNeg.lt(1),
    personality: enumOf(PERSONALITIES).optional(),
  })
  .strict();

const count = int.nonnegative();

/** One player's MatchStats counters (also kept in the match log, src/stats/matchRecord.ts). */
export const PlayerMatchStatsSchema = z
  .object({
    gathered: nonNeg,
    gatheredBy: z.object({ food: nonNeg, wood: nonNeg, gold: nonNeg }).strict(),
    killValue: nonNeg,
    unitsTrained: count,
    unitsLost: count,
    buildingsBuilt: count,
    // A partial record: only the types built so far have a key (enumOf keys would infer a full record).
    builtBy: z.record(buildingType, count) as unknown as z.ZodType<Partial<Record<BuildingType, number | undefined>>>,
    buildingsLost: count,
    ageUpAtMs: z.array(nonNeg),
    repairsDone: count,
  })
  .strict();

/** The match log's counters: a record stored before M18 has no repair count (0), gathered-by-type (zeros) nor built-by-type (none). */
export const StoredPlayerMatchStatsSchema = PlayerMatchStatsSchema.extend({
  repairsDone: count.default(0),
  gatheredBy: PlayerMatchStatsSchema.shape.gatheredBy.default({ food: 0, wood: 0, gold: 0 }),
  builtBy: PlayerMatchStatsSchema.shape.builtBy.default({}),
});

/** A score / population timeline point (player id order). */
export const TimelineSampleSchema = z.object({ tMs: nonNeg, scores: z.array(num), pops: z.array(nonNeg) }).strict();

/** MatchStats.snapshot(): counters by player id and the score / population timeline (player id order). */
export const MatchStatsSchema = z
  .object({
    players: z.record(idKey, PlayerMatchStatsSchema),
    timeline: z.array(TimelineSampleSchema),
  })
  .strict();

export type MatchStatsSchemaCheck = Assert<Exact<z.infer<typeof MatchStatsSchema>, Loose<MatchStatsSnapshot>>>;

export const SaveDataSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    createdAt: z.string().datetime(),
    /** The match's stable id (src/game/matchId.ts): the same in every save of one match; the match log's key. */
    matchId: z.string().min(1).max(64),
    gameTimeMs: nonNeg,
    setup: GameSetupConfigSchema,
    /** Derived from `setup` and the players, for slot lists. */
    meta: z
      .object({
        humanCiv: civId,
        humanAge: ageId,
        template: enumOf(MAP_TEMPLATES),
        mapSize: enumOf(MAP_SIZE_IDS),
        difficulty: enumOf(DIFFICULTIES),
        aiCount: int.nonnegative(),
      })
      .strict(),
    map: z
      .object({
        width: int.positive(),
        height: int.positive(),
        seed: int,
        /** Base64 of width × height terrain ids. */
        terrain: z.string(),
        /** Base64 of the width × height blocked mask. */
        blocked: z.string(),
      })
      .strict(),
    players: z.array(PlayerSchema).min(1),
    /** In `world.entities` order. */
    entities: z.array(z.object({ id: playerId, components: EntityComponentsSchema }).strict()),
    nextEntityId: playerId,
    /** Base64 fog states per player id (the human's and each AI's). */
    fogOfWar: z.record(idKey, z.string()),
    /** Each AI's state outside the ECS, by player id. */
    ai: z.record(idKey, AIPlayerStateSchema),
    camera: z.object({ tx: num, ty: num, zoom: num.positive() }).strict(),
    lightPhase: num,
    stats: MatchStatsSchema,
    /** A campaign mission's objective state (M13): indices of the objectives done. */
    campaign: z.object({ done: z.array(int.nonnegative()) }).strict().optional(),
  })
  .strict();

export type SaveData = z.infer<typeof SaveDataSchema>;
export type SavedPlayer = SaveData['players'][number];

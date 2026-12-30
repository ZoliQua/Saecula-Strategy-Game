import { applyMissionStart } from '../../campaign/missionStart';
import { missionSetup, type ScenarioId } from '../../campaign/missions';
import { CLASSIC_CIVS, DEFAULT_CIV } from '../../config/civs';
import { CombatSystem } from '../../ecs/systems/CombatSystem';
import { LandmarkSystem } from '../../ecs/systems/LandmarkSystem';
import { MonkSystem } from '../../ecs/systems/MonkSystem';
import { ConstructionSystem } from '../../ecs/systems/ConstructionSystem';
import { RepairSystem } from '../../ecs/systems/RepairSystem';
import { DeathSystem } from '../../ecs/systems/DeathSystem';
import { FarmRegenSystem } from '../../ecs/systems/FarmRegenSystem';
import { GatheringSystem } from '../../ecs/systems/GatheringSystem';
import { TradeSystem } from '../../ecs/systems/TradeSystem';
import { HillSystem } from '../../ecs/systems/HillSystem';
import { MovementSystem } from '../../ecs/systems/MovementSystem';
import { PathfindingSystem } from '../../ecs/systems/PathfindingSystem';
import { PopulationSystem } from '../../ecs/systems/PopulationSystem';
import { ProjectileSystem } from '../../ecs/systems/ProjectileSystem';
import { ResearchSystem } from '../../ecs/systems/ResearchSystem';
import { TowerCombatSystem } from '../../ecs/systems/TowerCombatSystem';
import { TrainingSystem } from '../../ecs/systems/TrainingSystem';
import { WonderSystem } from '../../ecs/systems/WonderSystem';
import { createEcsWorld, type EcsWorld } from '../../ecs/world';
import { createPlayers, type PlayerManager } from '../../game/PlayerManager';
import { generateMap, type MapTemplate } from '../../map/generator';
import { FogOfWarData } from '../../map/FogOfWarData';
import type { MapData } from '../../map/MapData';
import type { StatefulRng } from '../../map/random';
import { PathBudget } from '../../map/pathBudget';
import { spawnNewMatch } from '../../scenes/game/GameBootstrap';
import { resetUiStore } from '../../ui/store';
import type { PersonalityId } from '../../config/aiPersonality';
import {
  clampAllies,
  defaultSetupConfig,
  hasHill,
  hasRegicide,
  hasTimeVictory,
  hasWonderVictory,
  MAP_SIZE_IDS,
  MAP_SIZES,
  matchCivs,
  startResourcesFor,
  type Difficulty,
  type GameSetupConfig,
  type GameSpeed,
  type StartResourcesId,
  type TreatyMinutes,
  type VictoryMode,
} from '../../game/GameSetupConfig';
import { restoreMatch } from '../../save/deserializer';
import type { SaveData } from '../../save/schema';
import { serializeMatch, type MatchState } from '../../save/serializer';
import { MatchStats } from '../../stats/MatchStats';
import { TimeLimitWatch, timeRuleFor } from '../../game/timeVictory';
import { createVictoryChecker, type VictoryState } from '../../game/VictoryChecker';
import type { CivId } from '../../types';
import { AIPlayer, type AIStrategy } from '../AIPlayer';
import { applyDifficulty } from '../createStrategy';
import { buildMatchAIs } from '../matchAIs';
import { aiModeContext } from '../modeContext';
import { TransportSystem } from '../../ecs/systems/TransportSystem';
import { BellSystem } from '../../ecs/systems/BellSystem';
import { treatyActive, type TreatyGate } from '../../game/treaty';
import { chooseEnemyPlayer, freeForAllMode, freeForAllTargets } from '../targetPlayer';

export interface HeadlessMatchOptions {
  readonly seed: number;
  readonly size: number;
  /** Map template (default meadow). */
  readonly template?: MapTemplate;
  readonly aiCount: number;
  /** One strategy per AI player (ids 2..). */
  readonly strategy: (playerId: number) => AIStrategy;
  /** The StatefulRng each AI's strategy draws from (snapshot tests; sims use their own createRng). */
  readonly rng?: (playerId: number) => StatefulRng;
  /** Whom each AI attacks (default: the passive human, player 1; with allies, the live game's chooseEnemyPlayer). */
  readonly enemyOf?: (playerId: number) => number;
  /** Difficulty handicap per AI player (default: none). */
  readonly difficulty?: (playerId: number) => Difficulty;
  /** Drives the human slot (player 1) with an AI too, attacking `humanEnemy` (default: passive human). */
  readonly humanStrategy?: AIStrategy;
  /** Whom the AI-driven human attacks (default player 2, with allies chooseEnemyPlayer; read every step, so it may change). */
  readonly humanEnemy?: () => number;
  /** Civs of the human and the AIs (default: Hungarian human, seeded mixed AIs as in a real game). */
  readonly civs?: { readonly human: CivId; readonly ais: readonly CivId[] };
  /** The match can be won by a Wonder: WonderSystem runs and the AIs play for Wonders (default false). */
  readonly wonderVictory?: boolean;
  /** A campaign mission (M13): its fixed setup and start state replace the options' (seed, size and AI count must match it). */
  readonly mission?: ScenarioId;
  /** The match ends on score at the time limit: the AIs see the limit (default false). */
  readonly timeVictory?: boolean;
  /** The victory mode, in place of the two flags above (M19: Regicide spawns kings, King of the Hill a hill; both judge every step). */
  readonly victory?: VictoryMode;
  /** Free-for-all targets (M23) on or off; default from the setup (freeForAllMode, two or more AIs). Tests pin the pre-M23 match with false. */
  readonly freeForAll?: boolean;
  /** Personality per AI player, set on the Player before its strategy is built (default: none). */
  readonly personality?: (playerId: number) => PersonalityId | undefined;
  /** AIs on the human's team (M16 setup `allies`, clamped to 0..aiCount - 1; default 0). Stored in the setup only. */
  readonly allies?: number;
  /** Treaty length in game minutes (M16; default 0). Stored in the setup only. */
  readonly treatyMin?: TreatyMinutes;
  /** Starting-resource preset for every player (M16; default 'normal'). */
  readonly startResources?: StartResourcesId;
  /** Game-speed multiplier (M16; default 1). Stored in the setup only: `run` steps are game time. */
  readonly speed?: GameSpeed;
  /** The match id its saves carry (default `headless-<seed>`, so equal runs save equal). */
  readonly matchId?: string;
}

export interface HeadlessMatch {
  /** The match id (saved; a resumed match keeps it). */
  readonly matchId: string;
  readonly world: EcsWorld;
  readonly map: MapData;
  readonly players: PlayerManager;
  readonly ais: readonly AIPlayer[];
  /** The setup a live game would have had (from the options, or the save it resumed). */
  readonly setup: GameSetupConfig;
  /** The match statistics, counted while the match runs. */
  readonly stats: MatchStats;
  /** Advances every gameplay system (no rendering) by `stepMs`, `totalMs / stepMs` times. */
  run(totalMs: number, stepMs: number, onStep?: (timeMs: number) => boolean | void): void;
  readonly timeMs: () => number;
  /**
   * The match judged as the game judges it, campaign objectives aside: this
   * marks the defeated (Regicide: and brings down a kingless one's town
   * centres); the first decided result stands. Regicide and King of the
   * Hill also judge after every step, as every frame of the game does.
   */
  judge(): VictoryState;
  /** The match as a save; needs every AI built with an `rng` and no AI-driven human. */
  snapshot(now?: Date): SaveData;
}

/** The setup a headless match stands for: the options over defaultSetupConfig(seed). */
function setupOf(options: HeadlessMatchOptions): GameSetupConfig {
  const mapSize = MAP_SIZE_IDS.find((id) => MAP_SIZES[id].tiles === options.size);
  if (!mapSize) throw new RangeError(`No map size has ${options.size} tiles`);
  if (options.mission) {
    const setup = missionSetup(options.mission);
    if (setup.seed !== options.seed || setup.mapSize !== mapSize || setup.aiCount !== options.aiCount) throw new RangeError('options do not match the mission');
    return setup;
  }
  return {
    ...defaultSetupConfig(options.seed),
    aiCount: options.aiCount,
    template: options.template ?? 'meadow',
    mapSize,
    difficulty: options.difficulty?.(2) ?? 'medium',
    victory: options.victory ?? victoryOf(options.wonderVictory === true, options.timeVictory === true),
    allies: clampAllies(options.allies ?? 0, options.aiCount),
    treatyMin: options.treatyMin ?? 0,
    startResources: options.startResources ?? 'normal',
    speed: options.speed ?? 1,
  };
}

function victoryOf(wonder: boolean, time: boolean): GameSetupConfig['victory'] {
  if (wonder && time) return 'all';
  return wonder ? 'conquest_wonder' : time ? 'conquest_time' : 'conquest';
}

/**
 * The line-up a default headless skirmish of `seed` with `aiCount` AIs
 * drew before M21 (the mixed draw from the eight classic civs). Simulation
 * tests whose measurements are not about the civ mix pass it as `civs`,
 * so the larger pool (Polish, later Ottoman) does not move their draw.
 */
export function classicCivs(seed: number, aiCount: number): { human: CivId; ais: CivId[] } {
  return matchCivs({ ...defaultSetupConfig(seed), aiCount }, CLASSIC_CIVS);
}

/**
 * A skirmish without Phaser: the template's map (meadow by default), starting entities, every
 * gameplay system in SystemRunner order and the AI players. The human
 * (player 1) stays passive; AIs attack it unless `enemyOf` pits them
 * against each other. With allies (M16 teams) and no `enemyOf`, each AI
 * picks its enemy as the live game does (chooseEnemyPlayer). Used by AI
 * simulation tests.
 */
export function createHeadlessMatch(options: HeadlessMatchOptions): HeadlessMatch {
  const setup = setupOf(options);
  resetUiStore(undefined, startResourcesFor(setup));
  const generated = generateMap({
    template: setup.template,
    width: options.size,
    height: options.size,
    seed: options.seed,
    playerCount: options.aiCount + 1,
  });
  const map = generated.map;
  const world = createEcsWorld();
  const civs = options.civs ?? matchCivs(options.mission ? setup : { ...defaultSetupConfig(options.seed), aiCount: options.aiCount });
  const players = createPlayers(civs.human, civs.ais, startResourcesFor(setup), setup.allies);
  if (options.mission) applyMissionStart(players, options.mission);
  spawnNewMatch(world, players, { mapData: map, starts: generated.playerStarts, walls: generated.walls }, setup);
  // M23: free-for-all picking needs two AIs and no mission; otherwise the old fixed enemies (AI -> 1, human -> 2) stay.
  const nearest = options.freeForAll ?? freeForAllTargets(freeForAllMode(setup), players);
  const ais = players.ais().map((p) => {
    if (options.difficulty) applyDifficulty(p, options.difficulty(p.id));
    const personality = options.personality?.(p.id);
    if (personality) p.personality = personality;
    const rng = options.rng?.(p.id);
    return new AIPlayer(p, options.strategy(p.id), rng ? { rng } : {});
  });
  const human = players.human();
  const humanAi = options.humanStrategy && human ? new AIPlayer(human, options.humanStrategy) : null;
  return assemble({
    matchId: options.matchId ?? `headless-${options.seed}`,
    setup,
    world,
    map,
    players,
    ais,
    humanAi,
    humanEnemy: options.humanEnemy ?? (players.hasTeams() || nearest ? () => chooseEnemyPlayer(players, 1, world, nearest) : () => 2),
    enemyOf: options.enemyOf ?? defaultEnemyOf(players, world, nearest),
    freeForAll: nearest,
    startMs: 0,
    camera: { tx: options.size / 2, ty: options.size / 2, zoom: 1 },
    lightPhase: 0,
    stats: new MatchStats(world, players, 0),
  });
}

/**
 * A headless match continued from a save: the saved world, map, fogs and
 * players, and AIs rebuilt and restored by the live game's own
 * buildMatchAIs. AIs attack the human (with allies: chooseEnemyPlayer), as
 * in a default headless match.
 */
export function resumeHeadlessMatch(save: SaveData): HeadlessMatch {
  resetUiStore();
  const r = restoreMatch(save);
  const ais = buildMatchAIs(r.players.ais(), {
    seed: r.setup.seed,
    difficulty: r.setup.difficulty,
    fogOf: (id) => r.fogs.get(id) ?? new FogOfWarData(r.mapData.width, r.mapData.height),
    states: r.aiStates,
  });
  return assemble({
    matchId: r.matchId,
    setup: r.setup,
    world: r.world,
    map: r.mapData,
    players: r.players,
    ais,
    humanAi: null,
    humanEnemy: () => 2,
    enemyOf: defaultEnemyOf(r.players, r.world, freeForAllTargets(freeForAllMode(r.setup), r.players)),
    freeForAll: freeForAllTargets(freeForAllMode(r.setup), r.players),
    startMs: r.gameTimeMs,
    camera: r.camera,
    lightPhase: r.lightPhase,
    stats: r.stats,
  });
}

/** Whom each AI attacks by default: the human (player 1), or with allies / in free-for-all Regicide and King of the Hill (`nearest`) the live game's choice (SystemRunner). */
function defaultEnemyOf(players: PlayerManager, world: EcsWorld, nearest: boolean): (playerId: number) => number | undefined {
  return players.hasTeams() || nearest ? (id) => chooseEnemyPlayer(players, id, world, nearest) : () => 1;
}

/** The AI context with `enemyPlayerId` only when there is one (undefined = every hostile, as in SystemRunner). */
function withEnemy<T extends object>(base: T, enemy: number | undefined): T & { enemyPlayerId?: number } {
  return enemy === undefined ? base : { ...base, enemyPlayerId: enemy };
}

interface MatchParts {
  readonly matchId: string;
  readonly setup: GameSetupConfig;
  readonly world: EcsWorld;
  readonly map: MapData;
  readonly players: PlayerManager;
  readonly ais: readonly AIPlayer[];
  readonly humanAi: AIPlayer | null;
  readonly humanEnemy: () => number | undefined;
  readonly enemyOf: (playerId: number) => number | undefined;
  /** Waves fight any enemy unit (M23 free-for-all; AIContext.freeForAll). */
  readonly freeForAll: boolean;
  readonly startMs: number;
  readonly camera: MatchState['camera'];
  readonly lightPhase: number;
  readonly stats: MatchStats;
}

/** The systems and the step loop over a built (or restored) match. */
function assemble(parts: MatchParts): HeadlessMatch {
  const { setup, world, map, players, ais, humanAi, humanEnemy, enemyOf, freeForAll, stats } = parts;
  const human = players.human();
  const fogFor = (id: number): FogOfWarData | null =>
    (id === human?.id ? humanAi?.fog : ais.find((a) => a.player.id === id)?.fog) ?? null;
  // Same per-frame A* budget as the game (scaled to the step length).
  const paths = new PathBudget();
  const wonderVictory = hasWonderVictory(setup.victory);
  const isDefeated = (id: number) => players.get(id)?.defeated ?? false;
  let now = parts.startMs;
  // The treaty (M16): from the setup and this match's clock, like the live runner.
  const treaty: TreatyGate = () => treatyActive(setup, now);
  // Game time for hit buildings (M18: no repair under fire), like the live runner.
  const gameNow = (): number => now;
  const systems = {
    // The town bell (M36): only the human rings it, so it never acts in an AI-only match.
    bell: new BellSystem(world, map, paths),
    pathfinding: new PathfindingSystem(world, map, paths),
    gathering: new GatheringSystem(world, map, players, paths),
    trade: new TradeSystem(world, map, players, paths),
    landmarks: new LandmarkSystem(world, players),
    farms: new FarmRegenSystem(world),
    construction: new ConstructionSystem(world, map, paths, players),
    repair: new RepairSystem(world, map, paths, players, { now: gameNow }),
    training: new TrainingSystem(world, map, players),
    research: new ResearchSystem(world, players),
    towers: new TowerCombatSystem(world, fogFor, players, treaty),
    combat: new CombatSystem(world, map, players, paths, treaty, gameNow),
    monks: new MonkSystem(world, map, (id) => players.get(id)?.civ ?? DEFAULT_CIV, (id) => players.get(id), paths, players, treaty),
    projectiles: new ProjectileSystem(world, players, treaty, gameNow),
    movement: new MovementSystem(world, players, map),
    transports: new TransportSystem(world, map),
    death: new DeathSystem(world, map),
    wonders: new WonderSystem(world, wonderVictory, treaty),
    hill: new HillSystem(world, players, treaty),
    population: new PopulationSystem(world, 1, players),
  };
  const timeLimit = hasTimeVictory(setup.victory) ? new TimeLimitWatch(players, stats, now) : null;
  const checker = createVictoryChecker(setup.victory, world, players, timeRuleFor(setup.victory, stats, () => now));
  let decided: VictoryState | null = null;
  const judge = (): VictoryState => {
    if (decided) return decided;
    const state = checker.check();
    if (state.kind !== 'playing') decided = state;
    return state;
  };
  // Only in the M19 modes: stepping never marked anybody in the older ones, and their sims must not move.
  const regicide = hasRegicide(setup.victory);
  const judgesEachStep = regicide || hasHill(setup.victory);
  const step = (dt: number) => {
    now += dt;
    paths.reset(dt);
    systems.landmarks.update(dt);
    systems.bell.update();
    systems.pathfinding.update();
    systems.gathering.update(dt);
    systems.trade.update(dt);
    systems.farms.update(dt);
    systems.construction.update(dt);
    systems.repair.update(dt);
    systems.training.update(dt);
    systems.research.update(dt);
    systems.towers.update(dt);
    systems.combat.update(dt);
    systems.monks.update(dt);
    systems.projectiles.update(dt);
    systems.movement.update(dt);
    systems.transports.update(dt);
    systems.death.update(dt);
    systems.wonders.update(dt);
    systems.hill.update(dt);
    timeLimit?.advance(dt);
    const timeVictory = timeLimit?.view();
    const base = { world, mapData: map, wonderVictory, isDefeated, teams: players, treatyActive: treaty(), ...(timeVictory && { timeVictory }), ...aiModeContext(world, players, regicide), ...(freeForAll && { freeForAll }) };
    for (const ai of ais) ai.update(withEnemy(base, enemyOf(ai.player.id)), dt);
    humanAi?.update(withEnemy(base, humanEnemy()), dt);
    systems.population.update();
    stats.update(dt);
    if (judgesEachStep) judge();
  };
  return {
    matchId: parts.matchId,
    world,
    map,
    players,
    ais,
    setup,
    stats,
    timeMs: () => now,
    judge,
    snapshot(date) {
      if (humanAi) throw new Error('A headless match with an AI-driven human cannot be saved');
      const fogs = new Map<number, FogOfWarData>();
      for (const ai of ais) if (ai.fog) fogs.set(ai.player.id, ai.fog);
      const state: MatchState = { matchId: parts.matchId, setup, world, players, mapData: map, fogs, ais, gameTimeMs: now, camera: parts.camera, lightPhase: parts.lightPhase, stats };
      return serializeMatch(state, date);
    },
    run(totalMs, stepMs, onStep) {
      // The stats listen only while the match steps: a headless match is never torn down,
      // so a permanent listener would outlive it (sims build many matches per process).
      const detach = stats.attach();
      try {
        const steps = Math.ceil(totalMs / stepMs);
        for (let i = 0; i < steps; i++) {
          step(stepMs);
          if (onStep?.(now) === true) return;
        }
      } finally {
        detach();
      }
    },
  };
}

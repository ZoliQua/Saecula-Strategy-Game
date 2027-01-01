import { CliffBuildingSort } from '../../ecs/systems/occlusion/CliffBuildingSort';
import { DEFAULT_CIV } from '../../config/civs';
import { UnitXRay } from '../../ecs/systems/occlusion/UnitXRay';
import type Phaser from 'phaser';
import { AIPlayer } from '../../ai/AIPlayer';
import { audio } from '../../audio/AudioManager';
import { AudioWatch } from '../../audio/AudioWatch';
import { applyDifficulty, hasPersonality } from '../../ai/createStrategy';
import { buildMatchAIs } from '../../ai/matchAIs';
import { aiModeContext } from '../../ai/modeContext';
import { pickPersonality } from '../../ai/personality';
import type { AIPlayerState } from '../../ai/strategyState';
import type { AIThoughts } from '../../ai/thoughts';
import { AgeUpFxSystem } from '../../ecs/systems/AgeUpFxSystem';
import { AmbientFxSystem } from '../../ecs/systems/AmbientFxSystem';
import { BuildingFxSystem } from '../../ecs/systems/BuildingFxSystem';
import { CombatFxSystem } from '../../ecs/systems/CombatFxSystem';
import { CombatSystem } from '../../ecs/systems/CombatSystem';
import { EngageSystem } from '../../ecs/systems/EngageSystem';
import { fogCanSee } from './OrderIssuer';
import { CrownSystem } from '../../ecs/systems/CrownSystem';
import { LandmarkSystem } from '../../ecs/systems/LandmarkSystem';
import { MonkSystem } from '../../ecs/systems/MonkSystem';
import { ConstructionSystem } from '../../ecs/systems/ConstructionSystem';
import { RepairSystem } from '../../ecs/systems/RepairSystem';
import { playerWallet, uiWallet } from '../../ecs/research';
import { showHudNotice } from '../../ui/HUD';
import { DeathSystem } from '../../ecs/systems/DeathSystem';
import { FarmRegenSystem } from '../../ecs/systems/FarmRegenSystem';
import { FogOfWarSystem } from '../../ecs/systems/FogOfWarSystem';
import { GatheringSystem } from '../../ecs/systems/GatheringSystem';
import { TradeSystem } from '../../ecs/systems/TradeSystem';
import { HealthBarSystem } from '../../ecs/systems/HealthBarSystem';
import { HillMarkerSystem } from '../../ecs/systems/HillMarkerSystem';
import { HillSystem } from '../../ecs/systems/HillSystem';
import { MovementSystem } from '../../ecs/systems/MovementSystem';
import { PathfindingSystem } from '../../ecs/systems/PathfindingSystem';
import { PopulationSystem } from '../../ecs/systems/PopulationSystem';
import { ProjectileRenderSystem } from '../../ecs/systems/ProjectileRenderSystem';
import { ProjectileSystem } from '../../ecs/systems/ProjectileSystem';
import { ResearchSystem } from '../../ecs/systems/ResearchSystem';
import { RenderSystem } from '../../ecs/systems/RenderSystem';
import { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import { TowerCombatSystem } from '../../ecs/systems/TowerCombatSystem';
import { TrainingSystem } from '../../ecs/systems/TrainingSystem';
import { WonderSystem } from '../../ecs/systems/WonderSystem';
import { WildlifeSystem } from '../../ecs/systems/WildlifeSystem';
import { TrailFxSystem } from '../../ecs/systems/TrailFxSystem';
import { WindFxSystem } from '../../ecs/systems/WindFxSystem';
import type { DevFx } from './devTools';
import { townCentres } from '../../ecs/systems/wildlife/wildlifeView';
import type { SeasonState } from '../../game/seasons';
import type { WeatherState } from '../../game/weather';
import type { EcsWorld } from '../../ecs/world';
import { AGE_UP_FX } from '../../config/visual';
import { areAllies, isFriendly } from '../../game/diplomacy';
import { tradeRouteView } from '../../game/trade';
import { AttackAlerts } from '../../game/attackAlerts';
import { KingWatch } from '../../game/kingWatch';
import { hu } from '../../i18n/hu';
import { settingsStore } from '../../ui/settings';
import { uiStore } from '../../ui/store';
import { gameEvents } from '../../game/events';
import type { Difficulty } from '../../game/GameSetupConfig';
import type { PlayerManager } from '../../game/PlayerManager';
import { FogOfWarData } from '../../map/FogOfWarData';
import { PathBudget } from '../../map/pathBudget';
import { PATHFINDS_MAX_PER_TICK, PATHFINDS_PER_FRAME } from '../../config/constants';
import { keepWallKeys } from '../../iso/art/walls/commonWallPieces';
import { screenToTile, type TileCoord } from '../../iso/coordinates';
import type { MapData } from '../../map/MapData';
import type { TileMap } from '../../map/TileMap';
import { MatchStats } from '../../stats/MatchStats';
import { TimeLimitWatch } from '../../game/timeVictory';
import type { AgeId, CivId } from '../../types';
import type { CameraController } from '../systems/CameraController';
import { evictionTimer } from './artLoadPlan';
import { TransportSystem } from '../../ecs/systems/TransportSystem';
import { BellSystem } from '../../ecs/systems/BellSystem';
import { chooseEnemyPlayer, freeForAllTargets } from '../../ai/targetPlayer';
import { treatyClockFor, type TreatyClock, type TreatyGate } from '../../game/treaty';

export interface SystemRunnerOptions {
  readonly difficulty: Difficulty;
  /** The match can be won by holding a Wonder: WonderSystem runs and the AIs play for Wonders. */
  readonly wonderVictory: boolean;
  /** The match ends on score at TIME_VICTORY.limitMs: the AIs see the limit. */
  readonly timeVictory?: boolean;
  /** Regicide (M19): the kings wear crowns, the human hears of them and the AIs play for them (default false). */
  readonly regicide?: boolean;
  /** Regicide or King of the Hill outside a mission (M23, freeForAllMode): AIs pick their nearest enemy (default false). */
  readonly freeForAll?: boolean;
  /** Game time the match starts at (a save's clock); default 0. */
  readonly startMs?: number;
  /** The match seed (config.seed). */
  readonly seed: number;
  /** Treaty length in game minutes (M16, setup.treatyMin); default 0 = none. Counted from game time 0. */
  readonly treatyMin?: number;
  /**
   * A loaded save: every player's saved fog by id and each AI's saved state.
   * The players' difficulty handicap and personality come from the save too,
   * and so do the match statistics.
   */
  readonly restore?: {
    readonly fogs: ReadonlyMap<number, FogOfWarData>;
    readonly ais: ReadonlyMap<number, AIPlayerState>;
    readonly stats: MatchStats;
  };
}

/** Owns every per-frame system and ticks them in a fixed, deterministic order. */
export class SystemRunner {
  readonly fogData: FogOfWarData;
  readonly selection: SelectionSystem;
  /** Scores and the timeline, counted while the match runs (a save keeps them). */
  readonly stats: MatchStats;
  private readonly detachStats: () => void;
  private readonly render: RenderSystem;
  private readonly pathfinding: PathfindingSystem;
  private readonly movement: MovementSystem;
  private readonly gathering: GatheringSystem;
  private readonly trade: TradeSystem;
  private readonly landmarks: LandmarkSystem;
  private readonly farms: FarmRegenSystem;
  private readonly construction: ConstructionSystem;
  private readonly repair: RepairSystem;
  private readonly training: TrainingSystem;
  private readonly research: ResearchSystem;
  private readonly population: PopulationSystem;
  private readonly combat: CombatSystem;
  /** The human's self-defence, attack-move and waypoints (M26); none without a human. */
  private readonly engage: EngageSystem | null;
  private readonly monks: MonkSystem;
  private readonly transports: TransportSystem;
  private readonly bell: BellSystem;
  private readonly towers: TowerCombatSystem;
  private readonly projectiles: ProjectileSystem;
  private readonly projectileRender: ProjectileRenderSystem;
  private readonly death: DeathSystem;
  private readonly wonders: WonderSystem;
  /** King of the Hill's clocks (M19): idle without a hill entity. */
  private readonly hill: HillSystem;
  private readonly wonderVictory: boolean;
  /** The treaty clock (M16): game time against setup.treatyMin. */
  private readonly treatyClock: TreatyClock;
  /** The treaty gate the combat systems, the AIs and the human's orders share (M16). */
  readonly treaty: TreatyGate;
  /** Game time (ms) from the save's clock (`startMs`), advanced first each frame: hit buildings record it (M18). */
  private gameMs: number;
  /** The time limit as the AIs see it (null: no time victory). */
  private readonly timeLimit: TimeLimitWatch | null;
  private readonly isDefeated: (playerId: number) => boolean;
  private readonly healthBars: HealthBarSystem;
  private readonly fogOfWar: FogOfWarSystem;
  private readonly ambientFx: AmbientFxSystem;
  /** Deer, birds and fish (M38): render only. */
  readonly wildlife: WildlifeSystem;
  /** Wakes, dust, snow prints and work particles (M39); the wind and falling leaves (M40): render only. */
  readonly trails: TrailFxSystem;
  readonly wind: WindFxSystem;
  private readonly combatFx: CombatFxSystem;
  private readonly ageUpFx: AgeUpFxSystem;
  private readonly buildingFx: BuildingFxSystem;
  private readonly cliffSort: CliffBuildingSort;
  private readonly xray: UnitXRay;
  /** The match is Regicide (M19): the AIs are told. */
  private readonly regicide: boolean;
  private readonly freeForAll: boolean;
  /** Regicide only (M19). */
  private readonly crowns: CrownSystem | null;
  private readonly kingWatch: KingWatch | null;
  /** The hill's ring and standards (M19): idle without a hill entity. */
  private readonly hillMarker: HillMarkerSystem;
  /** Game sounds from the ECS; `combatNear()` feeds the combat music. */
  readonly audioWatch: AudioWatch;
  /** The human's "under attack" alerts (M29): notice, horn, minimap ring, jump list. */
  private readonly attackAlerts: AttackAlerts;
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private aiPlayers: AIPlayer[] = [];
  /** Every player's fog by id: the human's (1) and each AI's. */
  private readonly fogById: Map<number, FogOfWarData>;
  private readonly humanId: number | undefined;
  /** The human's age (the music follows it). */
  private readonly humanAge: () => AgeId;
  private readonly unsubscribeAge: () => void;
  private readonly evictTimer: Phaser.Time.TimerEvent;
  /** Common wall pieces of the ages each civ's owners can show (keepWallKeys): eviction keeps them. */
  private keepWalls: Set<string>;
  /** A* searches shared by every system, refilled each frame. */
  private readonly paths = new PathBudget(PATHFINDS_PER_FRAME, PATHFINDS_MAX_PER_TICK);

  constructor(
    scene: Phaser.Scene,
    private readonly world: EcsWorld,
    private readonly mapData: MapData,
    private readonly tileMap: TileMap,
    private readonly cameraController: CameraController,
    private readonly players: PlayerManager,
    options: SystemRunnerOptions,
  ) {
    const { difficulty } = options;
    this.wonderVictory = options.wonderVictory;
    this.isDefeated = (id) => players.get(id)?.defeated ?? false;
    this.humanId = players.human()?.id;
    this.humanAge = () => players.human()?.age ?? 1;
    this.treatyClock = treatyClockFor(options);
    this.gameMs = options.startMs ?? 0;
    const gameNow = (): number => this.gameMs;
    this.treaty = this.treatyClock.gate;
    this.render = new RenderSystem(scene, world);
    this.render.setAgeSource((id) => players.get(id)?.age ?? 1);
    this.render.setCivSource((id) => players.get(id)?.civ ?? DEFAULT_CIV);
    this.keepWalls = keepWallKeys(civAges(players));
    this.selection = new SelectionSystem(scene, world);
    this.selection.setCivSource((id) => players.get(id)?.civ ?? DEFAULT_CIV);
    const viewer = this.humanId ?? 1;
    this.selection.setAllySource((id) => areAllies(players, id, viewer));
    this.selection.setRouteSource((e) => tradeRouteView(world, e, players));
    this.pathfinding = new PathfindingSystem(world, mapData, this.paths);
    this.movement = new MovementSystem(world, players, mapData);
    this.transports = new TransportSystem(world, mapData);
    this.bell = new BellSystem(world, mapData, this.paths);
    this.gathering = new GatheringSystem(world, mapData, players, this.paths);
    this.trade = new TradeSystem(world, mapData, players, this.paths);
    this.landmarks = new LandmarkSystem(world, players);
    this.farms = new FarmRegenSystem(world);
    this.construction = new ConstructionSystem(world, mapData, this.paths, players);
    // Repair (M18): the human pays from the UI store's stockpile, an AI from its Player.
    this.repair = new RepairSystem(world, mapData, this.paths, players, {
      walletOf: (p) => (p.isHuman ? uiWallet() : playerWallet(p)),
      humanId: this.humanId,
      notice: (m) => showHudNotice(m),
      now: gameNow,
    });
    this.training = new TrainingSystem(world, mapData, players);
    this.research = new ResearchSystem(world, players);
    this.population = new PopulationSystem(world, 1, players);
    this.combat = new CombatSystem(world, mapData, players, this.paths, this.treaty, gameNow);
    this.monks = new MonkSystem(world, mapData, (id) => players.get(id)?.civ ?? DEFAULT_CIV, (id) => players.get(id), this.paths, players, this.treaty);
    this.projectiles = new ProjectileSystem(world, players, this.treaty, gameNow);
    this.projectileRender = new ProjectileRenderSystem(scene, world);
    this.death = new DeathSystem(world, mapData);
    this.wonders = new WonderSystem(world, options.wonderVictory, this.treaty);
    this.hill = new HillSystem(world, players, this.treaty);
    this.healthBars = new HealthBarSystem(scene, world);
    const { restore } = options;
    this.stats = restore?.stats ?? new MatchStats(world, players, 0);
    this.detachStats = this.stats.attach();
    this.timeLimit = options.timeVictory === true ? new TimeLimitWatch(players, this.stats, options.startMs ?? 0) : null;
    const savedFog = (id: number) => restore?.fogs.get(id) ?? new FogOfWarData(mapData.width, mapData.height);
    this.fogData = savedFog(1);
    // Each AI sees through its own fog (perception, towers); scans are staggered across frames.
    const fogs = (this.fogById = new Map<number, FogOfWarData>([[1, this.fogData]]));
    const ais = players.ais();
    if (!restore) {
      for (const p of ais) {
        applyDifficulty(p, difficulty);
        if (hasPersonality(difficulty)) p.personality = pickPersonality(options.seed, p.id);
      }
    }
    // Throws on a saved state of another strategy kind; the caller treats that as a failed load.
    this.aiPlayers = buildMatchAIs(ais, {
      seed: options.seed,
      difficulty,
      fogOf: (id) => {
        const fog = savedFog(id);
        fogs.set(id, fog);
        return fog;
      },
      states: restore?.ais,
    });
    this.towers = new TowerCombatSystem(world, (id) => fogs.get(id) ?? null, players, this.treaty);
    // Shared vision (M16): the human's allies light its fog too.
    this.fogOfWar = new FogOfWarSystem(world, this.fogData, 1, undefined, (owner) => isFriendly(players, owner, viewer));
    this.render.setFogContext(this.fogData, 1);
    this.healthBars.setFogContext(this.fogData, 1);
    this.ambientFx = new AmbientFxSystem(scene, world);
    this.ambientFx.setFogContext(this.fogData, 1);
    // Keep-away points read on first use: a new match spawns its town centres after the runner.
    this.wildlife = new WildlifeSystem(scene, world, mapData, this.fogData, options.seed, () => townCentres(world));
    this.trails = new TrailFxSystem(scene, world, mapData, this.fogData, this.wildlife);
    this.wind = new WindFxSystem(scene, tileMap, this.fogData, options.seed);
    this.projectileRender.setFogContext(this.fogData);
    this.combatFx = new CombatFxSystem(scene, world, this.render);
    this.combatFx.setFogContext(this.fogData);
    this.engage = this.humanId === undefined ? null : new EngageSystem(world, { playerId: this.humanId, canSee: fogCanSee(this.fogData, this.humanId), teams: players, treaty: this.treaty });
    this.ageUpFx = new AgeUpFxSystem(scene, world, this.render);
    this.buildingFx = new BuildingFxSystem(scene, world);
    this.cliffSort = new CliffBuildingSort(world, tileMap);
    this.render.setBuildingDepth((e, depth) => this.cliffSort.depthOf(e, depth));
    this.xray = new UnitXRay(scene, world, tileMap.coverSources());
    this.selection.setRaisedDepth((e) => this.xray.raisedDepth(e));
    this.buildingFx.setFogContext(this.fogData);
    const regicide = (this.regicide = options.regicide === true);
    this.freeForAll = options.freeForAll === true;
    this.crowns = regicide ? new CrownSystem(scene, world, (e) => this.xray.raisedDepth(e)) : null;
    this.kingWatch = regicide ? new KingWatch(world, players, this.humanId, showHudNotice) : null;
    this.hillMarker = new HillMarkerSystem(scene, world, players, this.fogData, this.treaty);
    this.evictTimer = scene.time.addEvent({
      ...evictionTimer(restore !== undefined),
      loop: true,
      callback: () => this.evictUnusedArt(),
    });
    // Once the age-up wave has played out, drop age styles nobody shows any more (per civ).
    this.unsubscribeAge = gameEvents.on('ageChanged', () => {
      this.keepWalls = keepWallKeys(civAges(players));
      scene.time.delayedCall(AGE_UP_FX.maxSpreadMs + AGE_UP_FX.swapMs + 1500, () => {
        const active = players.all().filter((p) => !p.defeated);
        if (active.length === 0) return;
        this.render.releaseStaleAgeArt(
          (id) => active.find((p) => p.id === id)?.age,
          (civ) => minAge(active.filter((p) => p.civ === civ).map((p) => p.age)),
        );
      });
    });
    this.camera = scene.cameras.main;
    this.audioWatch = new AudioWatch(world, audio(), this.humanId, () => this.cameraTile());
    this.attackAlerts = new AttackAlerts(world, this.humanId, () => this.cameraTile(), (alert) => {
      const key = settingsStore.getState().keys.alertJump.label;
      showHudNotice(alert.building ? hu.hud.attackedBuilding(key) : hu.hud.attackedUnits(key));
      audio().playSFX('notification_attacked');
      uiStore.getState().pushAlert(alert);
    });
    audio().setMusicScene('game', options.seed);
    this.updateListener();
    // Game start: the menu / preload art of civs not in this match goes now (design decision 7).
    this.render.releaseAbsentCivs(activeCivs(players));
  }

  /** Frees generated art nothing shows (old wall joins, Wonder stages, absent civs): the eviction timer, and whenever the background art queue empties. */
  evictUnusedArt(): void {
    this.render.releaseUnusedArt(this.keepWalls);
    this.render.releaseAbsentCivs(activeCivs(this.players));
  }

  /** The AI players, in tick order (saved games snapshot and restore them). */
  ais(): readonly AIPlayer[] {
    return this.aiPlayers;
  }

  /** Every player's fog of war by player id (saved games). */
  fogs(): ReadonlyMap<number, FogOfWarData> {
    return this.fogById;
  }

  /** What each AI is thinking, for the dev-only overlay. */
  aiThoughtSources(): { playerId: number; color: number; age: number; thoughts: AIThoughts | undefined }[] {
    return this.aiPlayers.map((ai) => ({
      playerId: ai.player.id,
      color: ai.player.color,
      age: ai.player.age,
      thoughts: ai.strategy.thoughts?.(),
    }));
  }

  /** Treaty time left (M16; 0: over or none), for the HUD countdown. */
  treatyLeftMs(): number {
    return this.treatyClock.leftMs();
  }

  /** `delta` is game time (speed-scaled); `realDelta` drives the camera. */
  update(time: number, delta: number, realDelta: number = delta): void {
    // The treaty clock reads this frame's game time (the scene's clock adds the same delta after the runner).
    this.treatyClock.advance(delta);
    this.gameMs += delta;
    this.cameraController.update(realDelta);
    this.tileMap.update(time, delta);
    this.paths.reset(delta);
    // First: every later system sees this tick's landmark state (M17).
    this.landmarks.update(delta);
    this.engage?.update(delta);
    this.bell.update();
    this.pathfinding.update();
    this.gathering.update(delta);
    this.trade.update(delta);
    this.farms.update(delta);
    this.construction.update(delta);
    this.repair.update(delta);
    this.training.update(delta);
    this.research.update(delta);
    this.towers.update(delta);
    this.combat.update(delta);
    this.monks.update(delta);
    this.projectiles.update(delta);
    this.movement.update(delta);
    this.transports.update(delta);
    this.death.update(delta);
    this.wonders.update(delta);
    this.hill.update(delta);
    this.timeLimit?.advance(delta);
    const timeVictory = this.timeLimit?.view();
    const base = { world: this.world, mapData: this.mapData, wonderVictory: this.wonderVictory, isDefeated: this.isDefeated, teams: this.players, treatyActive: this.treaty(), ...(timeVictory && { timeVictory }), ...aiModeContext(this.world, this.players, this.regicide) };
    // Free-for-all Regicide / King of the Hill: every AI takes its nearest standing enemy (M23).
    const nearest = this.freeForAll;
    const ctx = freeForAllTargets(nearest, this.players) ? { ...base, freeForAll: true } : base;
    for (const ai of this.aiPlayers) {
      // Whom this AI attacks, re-chosen every decision (M16 teams; without allies: the human).
      const enemy = this.humanId === undefined ? undefined : chooseEnemyPlayer(this.players, ai.player.id, this.world, nearest);
      ai.update(enemy === undefined ? ctx : { ...ctx, enemyPlayerId: enemy }, delta);
    }
    this.population.update();
    this.stats.update(delta);
    this.kingWatch?.update(this.gameMs);
    this.fogOfWar.update(delta);
    this.tileMap.applyFog(this.fogData);
    this.render.update();
    this.xray.update();
    // After the X-ray: selection rings follow this frame's raised depths (xray.raisedDepth).
    this.selection.update();
    this.crowns?.update();
    this.hillMarker.update(time);
    this.buildingFx.update(delta, realDelta);
    this.projectileRender.update();
    this.healthBars.update();
    this.ambientFx.update(delta);
    this.wildlife.update(delta, realDelta);
    this.trails.update(delta);
    this.wind.update(realDelta);
    this.combatFx.update();
    this.updateListener();
    this.audioWatch.update(time);
    // performance.now(): the clock the minimap ring and the jump key read.
    this.attackAlerts.update(performance.now());
    audio().feedMusic(this.humanAge(), this.audioWatch.combatNear(), this.audioWatch.movingUnits());
  }

  /** Snow on roofs, 0..1 (SeasonDirector onSnow, M37). */
  setSnow(amount: number): void {
    this.buildingFx.setSnow(amount);
    this.wildlife.setWinter(amount);
    this.trails.setSnow(amount);
  }

  /** Weather and season (MatchWeather onClimate, M38): the birds follow them. */
  setClimate(w: WeatherState, s: SeasonState): void {
    this.wildlife.setClimate(w, s);
    this.trails.setClimate(w);
    this.wind.setClimate(w, s);
  }

  /** The render-only effects the dev hooks reach (window.__wildlife, __trails, __wind, __buildfx). */
  devFx(): DevFx {
    return { wildlife: this.wildlife, trails: this.trails, wind: this.wind, buildings: this.buildingFx };
  }

  /** The tile under the camera centre (the audio listener). */
  private cameraTile(): TileCoord {
    const cam = this.camera;
    return screenToTile({ sx: cam.scrollX + cam.width * cam.originX, sy: cam.scrollY + cam.height * cam.originY });
  }

  /** The audio listener: the camera centre, hearing only what the human currently sees (no fog leak). */
  private updateListener(): void {
    const fog = this.fogData;
    audio().setListener(this.cameraTile(), (tx, ty) => fog.isVisible(tx, ty));
  }

  destroy(): void {
    this.detachStats();
    this.audioWatch.destroy();
    this.attackAlerts.destroy();
    // The match is over: the listener's fog and camera closure go with it.
    audio().clearListener();
    this.unsubscribeAge();
    this.evictTimer.remove();
    this.cliffSort.destroy();
    this.xray.destroy();
    this.crowns?.destroy();
    this.kingWatch?.destroy();
    this.hillMarker.destroy();
    this.ageUpFx.destroy();
    this.buildingFx.destroy();
    this.ambientFx.destroy();
    this.wildlife.destroy();
    this.trails.destroy();
    this.wind.destroy();
    this.combatFx.destroy();
    this.projectileRender.destroy();
  }
}

/** Civs of the players still in the game. */
function activeCivs(players: PlayerManager): Set<CivId> {
  return new Set(players.all().filter((p) => !p.defeated).map((p) => p.civ));
}

/** Ages each civ's active players are in. */
function civAges(players: PlayerManager): Map<CivId, Set<AgeId>> {
  const out = new Map<CivId, Set<AgeId>>();
  for (const p of players.all()) {
    if (p.defeated) continue;
    out.set(p.civ, (out.get(p.civ) ?? new Set<AgeId>()).add(p.age));
  }
  return out;
}

/** Lowest of `ages`, or undefined when empty. */
function minAge(ages: readonly AgeId[]): AgeId | undefined {
  return ages.length === 0 ? undefined : (Math.min(...ages) as AgeId);
}

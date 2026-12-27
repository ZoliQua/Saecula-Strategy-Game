import type { AttackAlert } from '../game/attackAlerts';
import type { Stance } from '../game/engage';
import { ALERTS } from '../config/constants';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { START_RESOURCES } from '../config/balance';
import { DEFAULT_CIV } from '../config/civs';
import type { HillClocksInfo } from '../game/hillClocks';
import type { Season } from '../game/seasons';
import type { Weather } from '../game/weather';
import type { MarketQuotes } from '../game/market';
import type { WonderClockInfo } from '../game/wonderClocks';
import type { VillagerActivity } from '../stats/villagerActivity';
import type {
  AgeId,
  BuildingType,
  CivId,
  Population,
  Resources,
  TechId,
  UnitType,
} from '../types';

export interface TrainingEntryInfo {
  unitType: UnitType;
  progress: number; // 0..1
}

export interface SelectedUnitInfo {
  kind: 'unit';
  id: number;
  ownerId: number;
  unitType: UnitType;
  /** The owner's civ (which civ's look the portrait shows). */
  civ: CivId;
  hp: { current: number; max: number };
  tile: { tx: number; ty: number };
  carrying?: { type: 'food' | 'wood' | 'gold'; amount: number };
  /** A transport's cargo (M14): how many units are aboard. */
  cargo?: number;
  /** A trader (M17); `route` while it shuttles: its two ends, whether the target is an ally's, the gold per leg. */
  trader?: true;
  route?: { home: BuildingType; target: BuildingType; ally: boolean; gold: number };
  /** Owned by the human's ally (M16). */
  ally?: true;
  /** A villager repairing a building (M18): its role line says so. */
  repairing?: true;
}

export interface SelectedBuildingInfo {
  kind: 'building';
  id: number;
  ownerId: number;
  buildingType: BuildingType;
  /** The owner's civ (queue portraits and the owner badge). */
  civ: CivId;
  /** Texture the building is drawn with (age style + team colour), for the portrait. */
  textureKey?: string;
  hp: { current: number; max: number };
  tile: { tx: number; ty: number };
  constructionProgress?: number;
  /** The owner's only standing town centre: deleting it loses the match (SelectionSystem). */
  lastTownCenter?: boolean;
  trainable?: readonly UnitType[];
  queue?: readonly TrainingEntryInfo[];
  /** Technologies this building type researches. */
  researchable?: readonly TechId[];
  research?: { techId: TechId; progress: number };
  /** Owned by the human's ally (M16). */
  ally?: true;
  /** A finished town centre's town bell (M36): villagers inside, and on their way. */
  shelter?: { inside: number; heading: number };
}

export interface SelectedResourceInfo {
  kind: 'resource';
  id: number;
  resourceType: 'food' | 'wood' | 'gold';
  amount: number;
  maxAmount: number;
  tile: { tx: number; ty: number };
}

export type SelectedEntityInfo =
  | SelectedUnitInfo
  | SelectedBuildingInfo
  | SelectedResourceInfo;

/** One campaign objective on the HUD (M13). */
export interface ObjectiveRowInfo {
  readonly text: string;
  readonly done: boolean;
  readonly have: number;
  readonly need: number;
  /** Show "have / need" (counted objectives: buildings, units, minutes). */
  readonly counted: boolean;
  /** The current step's hint (M18 tutorial), under the objective. */
  readonly hint?: string;
}

/**
 * The season and weather chip by the HUD clock (M37, display only):
 * `remainingMs` is the game time left of a cycling season, Infinity when
 * the setup fixes the season.
 */
export interface SeasonChipInfo {
  readonly season: Season;
  readonly weather: Weather;
  readonly remainingMs: number;
}

/** The time-victory clock on the HUD (HudSync, once a second). */
export interface TimeLimitInfo {
  readonly remainingMs: number;
  /** Who would win on score now (null: nobody standing). */
  readonly leaderId: number | null;
  /** The leader's player colour (0xRRGGBB). */
  readonly leaderColor: number | null;
  /** Inside the final TIME_VICTORY.holdLeadMs. */
  readonly final: boolean;
  /** A team match (M16): the leader line names the team ("Csapatod vezet"); absent = no teams. */
  readonly teams?: true;
}

/** One row of the side panel's score view (HudSync, once a second). */
export interface ScoreRowInfo {
  playerId: number;
  civ: CivId;
  color: number;
  isHuman: boolean;
  score: number;
  defeated: boolean;
  /** On the human's team (M16): the row carries a "Szövetséges" chip. */
  ally: boolean;
}

export type SidePanelView = 'score' | 'villagers';

/** The right-edge side panel: shown or folded to its tab, and which view (display state, never saved). */
export interface SidePanelState {
  open: boolean;
  view: SidePanelView;
}

export interface UiState {
  resources: Resources;
  population: Population;
  currentAge: AgeId;
  /** The human's civ (which civ's art the HUD pictures show). */
  civ: CivId;
  /** Technologies the human has finished. */
  researchedTechs: readonly TechId[];
  /** Limited buildings (wonder) the human already owns or is building. */
  uniqueBuilt: readonly BuildingType[];
  selectedEntity: SelectedEntityInfo | null;
  /** How many entities are selected (primary is `selectedEntity`). */
  selectionCount: number;
  /** The selection's stance (M27): its first own fighter's, null without one (the stance buttons hide). */
  selectionStance: Stance | null;
  /** Selected trainers a training order spreads over (M34) that are not researching; 0 without a trainer. */
  freeTrainers: number;
  placementBuilding: BuildingType | null;
  /** Wall line being dragged: segments to be built and their total wood cost. */
  wallPreview: { segments: number; wood: number } | null;
  /** In-game clock for the HUD (display only). */
  gameTimeMs: number;
  /** The match's current speed (M31), for the HUD chip (display only). */
  gameSpeed: number;
  /** Running Wonder countdowns, soonest first (empty in conquest-only matches). */
  wonders: readonly WonderClockInfo[];
  /** The time-victory clock (null: the match has no time limit). */
  timeLimit: TimeLimitInfo | null;
  /** King of the Hill (M19; HudSync once a second): the state and every clock; null in other modes. */
  hill: HillClocksInfo | null;
  /** Attack alerts (M29), oldest first, at most ALERTS.history; `atMs` is performance.now() time. Not saved. */
  alerts: readonly AttackAlert[];
  /** Treaty time left (M16; HudSync once a second): null with no treaty, 0 once it is over. */
  treatyLeftMs: number | null;
  /** The season and weather by the clock (M37); null outside a match. */
  seasonChip: SeasonChipInfo | null;
  /** A campaign mission's objectives (null outside the campaign). */
  objectives: { readonly title: string; readonly rows: readonly ObjectiveRowInfo[] } | null;
  /** Building whose delete button is armed (the next press deletes it), or null. */
  deleteArmedId: number | null;
  /** The refund percentage locked when the delete was armed: shown on the button and paid on confirm. */
  deleteArmedPct: number;
  sidePanel: SidePanelState;
  /** Every player's score, highest first. */
  scores: readonly ScoreRowInfo[];
  /** The human's villagers per activity. */
  villagerCounts: Readonly<Record<VillagerActivity, number>>;
  /** The human's market prices per lot (M17; HudSync and every trade): the market panel's labels. */
  marketQuotes: MarketQuotes | null;
}

export interface UiActions {
  setResources: (r: Partial<Resources>) => void;
  setPopulation: (p: Partial<Population>) => void;
  setAge: (age: AgeId) => void;
  setCiv: (civ: CivId) => void;
  setResearchedTechs: (techs: readonly TechId[]) => void;
  setUniqueBuilt: (types: readonly BuildingType[]) => void;
  setSelectedEntity: (info: SelectedEntityInfo | null, count?: number) => void;
  setSelectionStance: (stance: Stance | null) => void;
  setFreeTrainers: (n: number) => void;
  setPlacementBuilding: (type: BuildingType | null) => void;
  setWallPreview: (preview: { segments: number; wood: number } | null) => void;
  setGameTime: (ms: number) => void;
  setGameSpeed: (speed: number) => void;
  setWonders: (wonders: readonly WonderClockInfo[]) => void;
  setTimeLimit: (info: TimeLimitInfo | null) => void;
  setHill: (info: HillClocksInfo | null) => void;
  /** Adds an attack alert (M29), dropping the oldest past ALERTS.history. */
  pushAlert: (alert: AttackAlert) => void;
  setTreatyLeft: (ms: number | null) => void;
  setObjectives: (objectives: UiStore['objectives']) => void;
  /** Arms the delete of building `id` with the refund `refundPct` locked (null disarms). */
  setDeleteArmed: (id: number | null, refundPct?: number) => void;
  /** Opens the side panel on `view`. */
  showSidePanel: (view: SidePanelView) => void;
  /** Folds an open panel to its tab, or opens a folded one on its last view. */
  toggleSidePanel: () => void;
  setScores: (rows: readonly ScoreRowInfo[]) => void;
  setVillagerCounts: (counts: Readonly<Record<VillagerActivity, number>>) => void;
  setMarketQuotes: (quotes: MarketQuotes | null) => void;
  setSeasonChip: (chip: SeasonChipInfo | null) => void;
}

export type UiStore = UiState & UiActions;

const INITIAL: UiState = {
  resources: { ...START_RESOURCES.normal },
  population: { current: 3, cap: 10 },
  currentAge: 1,
  civ: DEFAULT_CIV,
  researchedTechs: [],
  uniqueBuilt: [],
  selectedEntity: null,
  selectionCount: 0,
  selectionStance: null,
  freeTrainers: 0,
  placementBuilding: null,
  wallPreview: null,
  gameTimeMs: 0,
  gameSpeed: 1,
  wonders: [],
  timeLimit: null,
  hill: null,
  alerts: [],
  treatyLeftMs: null,
  seasonChip: null,
  objectives: null,
  deleteArmedId: null,
  deleteArmedPct: 0,
  sidePanel: { open: true, view: 'score' },
  scores: [],
  villagerCounts: { food: 0, wood: 0, gold: 0, build: 0, idle: 0, other: 0 },
  marketQuotes: null,
};

export function createUiStore(): StoreApi<UiStore> {
  return createStore<UiStore>((set) => ({
    ...INITIAL,
    setResources: (r) =>
      set((state) => ({ resources: { ...state.resources, ...r } })),
    setPopulation: (p) =>
      set((state) => ({ population: { ...state.population, ...p } })),
    setAge: (age) => set({ currentAge: age }),
    setCiv: (civ) => set({ civ }),
    setResearchedTechs: (techs) => set({ researchedTechs: techs }),
    setUniqueBuilt: (types) => set({ uniqueBuilt: types }),
    // A different selection disarms a pending delete (a refresh of the same entity keeps it).
    setSelectedEntity: (info, count) =>
      set((state) => ({
        selectedEntity: info,
        selectionCount: count ?? (info ? 1 : 0),
        deleteArmedId: info && info.id === state.deleteArmedId ? state.deleteArmedId : null,
      })),
    setSelectionStance: (stance) => set({ selectionStance: stance }),
    setFreeTrainers: (n) => set({ freeTrainers: n }),
    setPlacementBuilding: (type) => set({ placementBuilding: type, wallPreview: null }),
    setWallPreview: (preview) => set({ wallPreview: preview }),
    setGameTime: (ms) => set({ gameTimeMs: ms }),
    setGameSpeed: (speed) => set({ gameSpeed: speed }),
    setWonders: (wonders) => set({ wonders }),
    setTimeLimit: (timeLimit) => set({ timeLimit }),
    setHill: (hill) => set({ hill }),
    pushAlert: (alert) => set((state) => ({ alerts: [...state.alerts, alert].slice(-ALERTS.history) })),
    setTreatyLeft: (treatyLeftMs) => set({ treatyLeftMs }),
    setObjectives: (objectives) => set({ objectives }),
    setDeleteArmed: (id, refundPct = 0) => set({ deleteArmedId: id, deleteArmedPct: id === null ? 0 : refundPct }),
    showSidePanel: (view) => set({ sidePanel: { open: true, view } }),
    toggleSidePanel: () => set((state) => ({ sidePanel: { ...state.sidePanel, open: !state.sidePanel.open } })),
    setScores: (rows) => set({ scores: rows }),
    setVillagerCounts: (counts) => set({ villagerCounts: counts }),
    setMarketQuotes: (marketQuotes) => set({ marketQuotes }),
    setSeasonChip: (seasonChip) => set({ seasonChip }),
  }));
}

/**
 * Back to a fresh match's UI state; `resources` is the human's starting
 * stock (a new skirmish passes its setup's preset, startResourcesFor).
 */
export function resetUiStore(store: StoreApi<UiStore> = uiStore, resources: Readonly<Resources> = INITIAL.resources): void {
  store.setState({
    resources: { ...resources },
    population: { ...INITIAL.population },
    currentAge: INITIAL.currentAge,
    civ: INITIAL.civ,
    researchedTechs: [],
    uniqueBuilt: [],
    selectedEntity: null,
    selectionCount: 0,
    selectionStance: null,
    freeTrainers: 0,
    placementBuilding: null,
    wallPreview: null,
    gameTimeMs: 0,
    gameSpeed: 1,
    wonders: [],
    timeLimit: null,
    hill: null,
    alerts: [],
    treatyLeftMs: null,
    seasonChip: null,
    objectives: null,
    deleteArmedId: null,
    deleteArmedPct: 0,
    sidePanel: { ...INITIAL.sidePanel },
    scores: [],
    villagerCounts: { ...INITIAL.villagerCounts },
    marketQuotes: null,
  });
}

/**
 * Default singleton store used by GameScene and HUDScene. Pinned on
 * globalThis so Vite HMR re-evaluations share a single instance
 * across both the game bundle and dynamic `import()` calls (this is
 * a dev-only quality-of-life; in the production bundle the module
 * is evaluated once anyway).
 */
const STORE_KEY = '__saecula_uiStore__';
interface GlobalHolder {
  [STORE_KEY]?: StoreApi<UiStore>;
}
const holder = globalThis as unknown as GlobalHolder;
export const uiStore: StoreApi<UiStore> = holder[STORE_KEY] ?? createUiStore();
holder[STORE_KEY] = uiStore;

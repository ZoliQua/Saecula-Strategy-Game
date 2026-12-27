/** Wildlife tuning (M38). View-only: nothing here may change game state, saves or AI. */
export const WILDLIFE = {
  /** XOR-ed into the map seed so wildlife never shares a random stream with the map generator. */
  salt: 0x0d33f00d,
  /** Herd count by map size: width <= 64 small, <= 96 medium, else large. */
  herds: { small: 3, medium: 5, large: 7 },
  /** Deer per herd, inclusive range. */
  herdSize: [3, 5],
  /** A herd home keeps this many tiles (Euclidean) from every start. */
  startClearTiles: 14,
  /** Minimum distance between two herd homes. */
  herdSpacingTiles: 12,
  /** A forest tile must lie within this Chebyshev distance of a home. */
  forestEdgeTiles: 2,
  placeTries: 400,
  /** Deer wander at most this far from the home. */
  homeRadius: 5,
  /** Ring-scan radius when a home turns impassable. */
  relocateRadius: 8,
  /** A threat this close sends the herd running. */
  fleeTiles: 5,
  /** Fleeing ends only once every threat is farther than this. */
  calmTiles: 9,
  fleeMinMs: 2500,
  calmMs: 4000,
  walkTilesPerSec: 0.55,
  runTilesPerSec: 2.8,
  grazeMs: [3000, 9000],
  idleMs: [1500, 4000],
  scanMs: 250,
  grazeFrameMs: 700,
  walkCycleTiles: 1.1,
  runCycleTiles: 2.2,
  winterTint: 0xa3a6ae,
  scale: 0.8,
  paintBudgetMs: 2,
} as const;

/** Crow and gull flights (M38). View-only. */
export const BIRDS = {
  flock: [5, 9],
  passEveryMs: [25000, 60000],
  winterFactor: 0.4,
  startleCooldownMs: 30000,
  startleZoneTiles: 6,
  flySpeedPx: 70,
  altitude: [60, 110],
  gullCircleMs: 14000,
  gullRadiusPx: [40, 90],
  flapFrameMs: 90,
  shadowAlpha: 0.18,
  maxFlocks: 3,
  /** Half-width (px) of a crossing flock and of a startled one. */
  crossSpreadPx: 48,
  startleSpreadPx: 36,
  /**
   * Birds never draw smaller on screen than this share of their world
   * size: at zoom 0.5 they are shown at 1.4× world size (shadows are not).
   */
  minScreenScale: 0.7,
} as const;

/** Fish jumping out of the water (M38). View-only. */
export const FISH_JUMP = {
  everyMs: [3500, 9000],
  durationMs: 900,
  arcPx: 18,
  ringMs: 1100,
  drops: 4,
} as const;

/**
 * M41 — life of buildings (view only): scaffolding over rising buildings,
 * flags waving in the wind, forge sparks. Pure appearance numbers.
 */

/** Scaffold overlay on a building under construction. Pixels are world px. */
export const SCAFFOLD = {
  /** Overlay texture scale relative to the building sprite. */
  scale: 0.5,
  /** Most scaffold overlays alive at once. */
  max: 8,
  /** Paint time budget per frame (ms). */
  paintBudgetMs: 1,
  /** Alpha threshold of the silhouette that gets scaffolding. */
  alphaMin: 160,
  /** Smallest frame height (art px / ART_SCALE) that gets scaffolding. */
  minFramePx: 60,
  /** Building types never scaffolded. */
  skipTypes: ['wall', 'farm', 'wonder'],
  /** Distance between vertical poles. */
  poleEveryPx: 20,
  /** Distance between horizontal ledgers. */
  ledgerEveryPx: 11,
  /** How far the scaffold sticks out past the silhouette. */
  overhangPx: 3,
  /** Scaffold height above the built rows (the work front). */
  leadPx: 10,
  /** Silhouette width (tiles) from which a ladder is drawn. */
  ladderMinWidth: 2,
  wood: 0x8a6238,
  woodDark: 0x5e3f22,
  plank: 0xa67c4a,
  /** Fade-out after completion (ms). */
  fadeOutMs: 700,
  /** Depth offset above the building. */
  depth: 0.012,
  /** Buildings this far outside the live camera view get no scaffold (world px). */
  viewMarginPx: 160,
  /** The unbuilt part of the building drawn as a faint plan. */
  ghost: { alpha: 0.16, tint: 0xe8dcc0, depth: 0.0002 },
} as const;

/** Waving cloth of flags and banners. */
export const FLAGS = {
  key: 'flag_cloth',
  frames: 8,
  big: { w: 26, h: 15 },
  small: { w: 18, h: 11 },
  origin: { x: 0.04, y: 0.15 },
  /** Frames per second: calm + wind × strength × gust. */
  rate: { calm: 1.2, wind: 5.5 },
  /** Cloth length factor; `full` = strength × gust at which it is fully out. */
  stretch: { calm: 0.72, full: 0.8 },
  /** Droop (rad, positive = tip down) in calm air. */
  droopRad: 0.32,
  /** Share of the wind direction angle added to the rotation. */
  tiltFactor: 0.35,
  depth: 0.001,
  /** Painted cloth strip (flagArt.ts), texture px: wave amplitude at the free end, waves along the cloth, crest light. */
  strip: { ampPx: 2.2, waves: 1.05, crest: 0.16, rim: 0.8 },
  maxInView: 120,
  viewMarginPx: 96,
  /** Longest real frame step the flag clock takes (ms): a tab switch does not spin the cloths. */
  maxStepMs: 100,
} as const;

/** Sparks over working forges. */
export const FORGE_SPARKS = {
  everyMs: 900,
  burst: [1, 3],
  liftPx: 12,
  lifeMs: [350, 700],
  speedY: [-60, -30],
  speedX: [-14, 14],
  gravityY: 140,
  scale: [0.12, 0.25],
  viewMarginPx: 64,
} as const;

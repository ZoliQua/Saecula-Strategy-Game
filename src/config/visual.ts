/**
 * Visual (non-gameplay) tuning: lighting, day cycle, cast shadows.
 * Gameplay stats live in balance.ts; nothing here affects game state.
 */

/**
 * Dev toggle. false = every world sprite keeps the default pipeline and
 * the original baked shading (the pre-lighting look); no normal maps,
 * shadows or window glows are generated.
 */
export const LIGHTING_ENABLED = true;

/** Phaser renderer light budget (point lights per frame, nearest first). */
export const MAX_LIGHTS = 12;

/** Real-time length of a full day cycle. */
export const DAY_CYCLE_MS = 12 * 60_000;
/** Where a new game starts in the cycle (0..1, see SKY_KEYS). */
export const DAY_START_PHASE = 0.16;
/** Fixed phase for the main-menu diorama (warm late afternoon). */
export const MENU_PHASE = 0.5;

/** Ground brightness never drops below this (readability at night). */
export const MIN_BRIGHTNESS = 0.55;

/** Sky keyframe: sun placement and light colours at one cycle phase. */
export interface SkyKey {
  /** Cycle phase 0..1. */
  readonly at: number;
  /** Sun height above the horizon, degrees. */
  readonly elevation: number;
  /**
   * Sun direction in the ground plane, degrees, screen-based:
   * 0 = from screen right, 90 = from the viewer (screen bottom),
   * 180 = from screen left, 270 = from behind (screen top).
   */
  readonly azimuth: number;
  /** Sun colour × intensity (linear multipliers, ~0..1). */
  readonly sun: readonly [number, number, number];
  /** Ambient colour (linear multipliers). */
  readonly ambient: readonly [number, number, number];
  /** Emissive window glow 0..1. */
  readonly glow: number;
}

/**
 * Dawn → day → golden hour → dusk → night → dawn. The sun rises on
 * the screen left and sets on the right, passing in front of the
 * camera so the visible walls catch light and shadows fall behind
 * buildings. At night a dim cool "moon" keeps the world readable.
 */
export const SKY_KEYS: readonly SkyKey[] = [
  { at: 0.0, elevation: 8, azimuth: 168, sun: [0.62, 0.42, 0.36], ambient: [0.5, 0.5, 0.62], glow: 0.55 },
  { at: 0.1, elevation: 22, azimuth: 150, sun: [0.66, 0.54, 0.42], ambient: [0.58, 0.57, 0.62], glow: 0.1 },
  { at: 0.25, elevation: 40, azimuth: 125, sun: [0.62, 0.6, 0.53], ambient: [0.6, 0.61, 0.64], glow: 0 },
  { at: 0.4, elevation: 46, azimuth: 95, sun: [0.62, 0.61, 0.55], ambient: [0.6, 0.61, 0.63], glow: 0 },
  { at: 0.55, elevation: 30, azimuth: 55, sun: [0.66, 0.52, 0.34], ambient: [0.55, 0.52, 0.5], glow: 0.05 },
  { at: 0.65, elevation: 12, azimuth: 30, sun: [0.74, 0.44, 0.26], ambient: [0.55, 0.48, 0.52], glow: 0.45 },
  { at: 0.73, elevation: 5, azimuth: 18, sun: [0.5, 0.3, 0.34], ambient: [0.48, 0.46, 0.6], glow: 0.9 },
  { at: 0.82, elevation: 34, azimuth: 120, sun: [0.16, 0.2, 0.32], ambient: [0.46, 0.5, 0.66], glow: 1 },
  { at: 0.92, elevation: 30, azimuth: 150, sun: [0.16, 0.2, 0.32], ambient: [0.46, 0.5, 0.66], glow: 1 },
];

/** Cast-shadow look. */
export const SHADOW = {
  /** Max shadow alpha (full sun). */
  alpha: 0.42,
  /** Shadow length per unit of screen height is capped here. */
  maxLength: 2.6,
  /** Silhouette blur in art px (pre-blurred into shadow textures). */
  blur: 3,
} as const;

/**
 * Unit cast-shadow sheets are stored at 1 / this of the art resolution
 * (the silhouette is blurred anyway; texture memory budget). Unit frame
 * boxes are sized to multiples of it so frames stay texel-aligned.
 */
export const UNIT_SHADOW_DOWNSCALE = 4;

/**
 * Painted (baked) face shading kept when lighting is on: 1 = full
 * baked contrast, 0 = flat albedo. Lighting supplies the rest.
 */
export const BAKED_SHADE_KEEP = 0.45;

/** Point lights: assumed height of a light above its ground point (world px). */
export const POINT_LIGHT_HEIGHT = 28;
/** Max simultaneous flash lights (muzzle flashes, explosions). */
export const FLASH_POOL_SIZE = 6;
/** Persistent lights scale between day and full night by this range. */
export const NIGHT_LIGHT_GAIN = { day: 0.3, night: 1 } as const;

/** Per projectile kind: drawn look in flight (world px; see ProjectileRenderSystem). */
export interface ShotLook {
  /** Release height at the shooter / landing height at the target, px above ground. */
  readonly liftFrom: number;
  readonly liftTo: number;
  /** Trail streak behind the shot (0 length = none). */
  readonly trailLength: number;
  readonly trailColor: number;
  readonly trailAlpha: number;
  /** Ground shadow width px and opacity at ground level. */
  readonly shadowWidth: number;
  readonly shadowAlpha: number;
}

export const SHOT_LOOK = {
  arrow: { liftFrom: 19, liftTo: 9, trailLength: 22, trailColor: 0xfff4dc, trailAlpha: 0.32, shadowWidth: 16, shadowAlpha: 0.55 },
  bolt: { liftFrom: 15, liftTo: 9, trailLength: 26, trailColor: 0xfff4dc, trailAlpha: 0.36, shadowWidth: 12, shadowAlpha: 0.55 },
  bullet: { liftFrom: 18, liftTo: 11, trailLength: 0, trailColor: 0xffffff, trailAlpha: 0, shadowWidth: 0, shadowAlpha: 0 },
  cannonball: { liftFrom: 11, liftTo: 4, trailLength: 34, trailColor: 0xcfc8bd, trailAlpha: 0.5, shadowWidth: 13, shadowAlpha: 0.55 },
} as const satisfies Record<'arrow' | 'bolt' | 'bullet' | 'cannonball', ShotLook>;

/** Combat VFX tuning (CombatFxSystem). Times in ms, sizes in world px. */
export const COMBAT_FX = {
  /** Muzzle point: px along the aim beyond the shot's release point (SHOT_LOOK.liftFrom). */
  muzzle: { bullet: 9, cannonball: 18 },
  muzzleFlashMs: { bullet: 70, cannonball: 110 },
  /** Light flashes: colour, radius px, duration, intensity. */
  light: {
    musket: { color: 0xffc070, radius: 90, ms: 110, intensity: 1.5 },
    cannon: { color: 0xffb060, radius: 170, ms: 180, intensity: 2.2 },
    blast: { color: 0xff9a40, radius: 230, ms: 420, intensity: 2.6 },
  },
  explosionFrameMs: 72,
  scorchLifeMs: 20_000,
  /** Fraction of the scorch's life before it starts to fade. */
  scorchHold: 0.35,
  stuckArrowMs: 2_400,
  hitFlashMs: 80,
  /** Camera shake for an on-screen cannon impact. */
  shake: { ms: 170, max: 0.0045, edgeKeep: 0.3 },
  /** When the falling body hits the ground in the death animation. */
  deathDustDelayMs: 380,
} as const;

/** How often unused generated art (old wall joins, Wonder stages) is freed, real ms (texture memory budget). */
export const ART_EVICT_INTERVAL_MS = 20_000;

/**
 * After a save loads, the first eviction runs this soon (real ms), once the
 * first frames have given the restored world its sprites: loading paints
 * wall pieces nobody shows, and waiting a full interval let the texture peak
 * pass the 256 MB budget on a large window.
 */
export const ART_EVICT_AFTER_LOAD_MS = 1_000;

/** Age-up transformation of a player's buildings (AgeUpFxSystem). Times in ms, sizes in world px. */
export const AGE_UP_FX = {
  /** Delay between consecutive buildings, rippling out from the town centre … */
  staggerMs: 280,
  /** … compressed so the last one starts within this time. */
  maxSpreadMs: 3600,
  /** Scaffolding + dust before the new style appears. */
  swapMs: 520,
  scaffoldInMs: 260,
  scaffoldOutMs: 650,
  /** Warm light flash at the swap: colour, radius per footprint tile, duration, intensity. */
  flash: { color: 0xffd9a0, radiusPerTile: 52, ms: 900, intensity: 2.2 },
  /** Particles per footprint tile (dust burst / rising sparks). */
  dustPerTile: 7,
  sparksPerTile: 5,
} as const;

/**
 * Tower archer platforms per age style (art px above the ground, painted
 * at ART_SCALE): the tower art stands its archer there and tower arrows
 * are released from that height (towerLaunchHeight).
 */
export const TOWER_PLATFORM_Z = { 1: 124, 2: 132, 3: 140 } as const;

/** Building damage, fire, collapse and construction effects (BuildingFxSystem). Times in ms, sizes in world px. */
export const BUILDING_FX = {
  /** HP fraction below which a finished building smokes and cracks … */
  smokeBelow: 0.66,
  /** … and below which it burns. */
  fireBelow: 0.33,
  /** Flames per footprint size (index = tiles across); wall segments burn on every other tile. */
  flamesBySize: [1, 1, 2, 3, 4],
  /** Most burning buildings / wall segments drawn with flames at once (nearest the view centre). */
  maxBurning: 14,
  maxBurningWalls: 10,
  /** Fire point lights at once (shared with torches; flashes keep their reserved slots). */
  maxFireLights: 4,
  fireLight: { color: 0xff8a3a, radius: 200, intensity: 2.3, flicker: 0.45 },
  flameFrameMs: 70,
  /** Emission intervals per source. */
  lightSmokeMs: 520,
  heavySmokeMs: 230,
  emberMs: 320,
  /** Collapse: dust and debris per footprint tile across, emitted over the collapse. */
  collapseDustPerTile: 22,
  collapseDebrisPerTile: 14,
  /** Rubble decal: total life after the building went down, and the fraction held at full opacity. */
  rubbleLifeMs: 30_000,
  rubbleHold: 0.4,
  /** Camera shake when a building of 3+ tiles across comes down on screen (strength per tile). */
  collapseShake: { ms: 320, perTile: 0.0012, edgeKeep: 0.3 },
  /** Hammer dust per strike of a builder's tool. */
  hammerDust: 4,
} as const;

/** Terrain relief and animated surfaces (Task 18). Sizes in world px unless noted. */
export const TERRAIN_LOOK = {
  /** Screen height of a cliff plateau above the ground (its vertical faces are this tall). */
  cliffHeight: 48,
  /** Max opacity of a plateau's sun shadow on the ground (stronger than SHADOW.alpha: the plateaus are massive). */
  cliffShadowAlpha: 0.6,
  /** Grid points per tile of the cliff relief and water fields (the surface shader's mask). */
  surfaceRes: 8,
  /** Shore distance (tiles) at which water reaches its deepest tint. */
  waterDeepTiles: 3.5,
  /** Forest: scale of trees on the forest edge vs. inside it (before per-tree jitter). */
  edgeTreeScale: 1.18,
  interiorTreeScale: 0.95,
  /** Zoom below which trees stop swaying (saves vertex work when the whole map is in view). */
  swayMinZoom: 0.7,
} as const;

/** The king's crown (M19): the HUD's amber accent, unlit; sizes in world px. */
export const CROWN = {
  gold: 0xffcf8f,
  band: 0xf5a857,
  edge: 0x2b1608,
  width: 14,
  height: 10,
  /** Above the feet: clears the tallest idle or walking frame of every knight-slot sheet (43.5) and its HP bar. */
  lift: 44,
  /** Over the body and its team layer (body + 0.0001), under whatever stands in front. */
  depthAboveBody: 0.0002,
  /** On the minimap, CSS px. */
  minimapWidth: 10,
  minimapHeight: 7,
  /** Its gap above the unit's centre: the owner's dot stays readable. */
  minimapRise: 2,
} as const;

/**
 * A selected trainer's rally point (M25): a small drawn flag in the owner's
 * colour on the tile (no texture). Sizes in world px.
 */
/** The selected units' queued waypoints and attack-move goal (M26, SelectionSystem): small ground marks. */
export const WAYPOINT_MARK = {
  ink: 0x2b1608,
  /** A waypoint: a dot of this radius. */
  dotRadius: 3,
  /** The attack-move goal: a cross of this half-size, in red. */
  crossHalf: 5,
  crossColor: 0xd0402a,
  /** A patrol's ends (M27): an iso ring of this half-width in the owner's colour. */
  patrolRingHalf: 7,
  /** Above the tile's ground and decor, under units standing in front. */
  depthAboveTile: 0.6,
} as const;

export const RALLY_FLAG = {
  ink: 0x2b1608,
  poleHeight: 22,
  clothWidth: 12,
  clothHeight: 8,
  /** The ground mark round the pole's foot. */
  footWidth: 14,
  footHeight: 7,
  /** Above the tile's ground and decor, under units standing in front. */
  depthAboveTile: 0.6,
} as const;

/**
 * The hill of King of the Hill (M19): a ring on the ground, four standards
 * and the minimap mark. Sizes in world px unless noted (the ring's radius
 * and dashes in tiles). The states differ in shape, not only in colour:
 * empty = cloths furled on a crossbar and a thin dashed ring; held = flying flags and a
 * solid band; contested = torn flags at half mast, crossed swords and a
 * band broken dark and light.
 */
export const HILL_MARK = {
  linen: 0xe8dcc0,
  linenShade: 0xa8946f,
  ink: 0x2b1608,
  wood: 0x6b4a2e,
  woodLight: 0xa77b4c,
  steel: 0xdfe3e8,
  gold: 0xffcf8f,
  goldShade: 0xf5a857,
  ring: {
    /** Over the terrain and its decals (-995), under the cast shadows (-990). */
    depths: { base: -994, glow: -993.5, line: -993 },
    cornerRadius: 0.9,
    cornerSteps: 8,
    /** The dark edge under each state's line (its `edge` is that edge's width). */
    shadeAlpha: 0.34,
    glow: { width: 12, alpha: 0.2 },
    empty: { width: 2.2, edge: 3.8, alpha: 0.7, dash: 0.34, gap: 0.3, fill: 0.045 },
    held: { width: 3.4, edge: 6, alpha: 0.95, fill: 0.11, sheen: { width: 1.1, alpha: 0.45 } },
    contested: { width: 4.4, edge: 7, alpha: 0.92, dash: 0.5, gap: 0.5, fill: 0.09, band: { width: 6.4, alpha: 0.8 } },
  },
  /** One slow breath of the glow while the clocks run (real ms), and how far it swings round 1. */
  breatheMs: 2600,
  breatheDepth: 0.45,
  /**
   * The standards' tiles lie this far past the zone's back and side corners
   * (each axis): far enough that no part covers a unit anywhere in the
   * zone, walking ones included. At the front corner none would be.
   */
  bannerOut: 1,
  /** Over the tile's decor and trees (+0.1), under its units (+0.3). */
  bannerDepth: 0.15,
  /** Each part of a standard over the one before. */
  partDepth: 0.0002,
  pole: { width: 14, height: 66, foot: 62 },
  flag: { width: 30, height: 26, top: 4, cloth: 18, wave: 2.6, frames: 6, lift: 55 },
  /** The contested cloth hangs this high (half mast). */
  tornLift: 40,
  furled: { width: 26, height: 18, lift: 54 },
  swords: { size: 26, lift: 70 },
  /** CSS px. */
  minimap: { minHalfWidth: 9, line: 1.4, glyphWidth: 11, glyphHeight: 13, fill: 0.3 },
} as const;

/** The hill's HUD clocks (M19). */
export const HILL_HUD = {
  /** An enemy clock with this much or less left puts the panel in its warning look. */
  warnMs: 120_000,
  /** More clocks than this go in two columns. */
  maxSingleColumn: 3,
} as const;

/** Unit X-ray silhouettes behind cliffs, buildings and trees (UnitXRay). Sizes in world px. */
export const XRAY = {
  /** Opacity of the team-colour silhouette. */
  alpha: 0.55,
  /** Hidden parts smaller than this (either side) get no silhouette. */
  minHiddenPx: 5,
  /** Column sampling step across a unit when measuring what hides it. */
  sampleStep: 3,
} as const;

/**
 * Terrain chunk streaming (texture memory budget, ChunkStreamer): a chunk
 * keeps its full-resolution texture only near the view, and a
 * half-resolution one a little further out (or everywhere in view when
 * zoomed out so far that half resolution is ≥ 1 texel per screen px).
 * Between lodZoom and midZoom the view gets a three-quarter (mid) texture.
 * Margins are screen px around the view; evictions use the wider `keep`
 * margins (hysteresis). Restores decode a stored PNG off the main thread
 * and install within `budgetMs` per frame.
 */
export const TERRAIN_STREAM = {
  /** Below this zoom chunks show their half-resolution texture. */
  lodZoom: 0.65,
  /** From lodZoom up to this zoom chunks near the view show the mid texture instead of the full one (M9). */
  midZoom: 0.97,
  /** The mid texture's resolution (linear, of the full one): mid at midZoom is as sharp as half at lodZoom. */
  midScale: 0.75,
  fullMargin: 96,
  fullKeepMargin: 160,
  halfMargin: 192,
  halfKeepMargin: 288,
  /** Main-thread ms per frame for installing restored chunks (at least one per frame). */
  budgetMs: 3,
  /** Every chunk keeps a texture at 1 / this resolution, always: terrain is never blank (camera jumps, fast zoom-out). */
  lowDownscale: 8,
  /** A failed decode is retried this many times (after `retryMs`); the low texture shows meanwhile. */
  decodeRetries: 2,
  retryMs: 500,
} as const;

/**
 * The attack alert's minimap ring (M29): a red ring that grows from
 * `minRadius` to `maxRadius` CSS px and fades, once every `periodMs`, for
 * ALERTS.pingMs; `line` is its stroke width in CSS px.
 */
export const ALERT_PING = { color: 0xff4a3a, periodMs: 1000, minRadius: 2.5, maxRadius: 10, line: 1.6 } as const;

/** Season timeline (M37): each season lasts `lengthMs`; the last `blendMs` blend toward the next one. */
export const SEASONS = { lengthMs: 900_000, blendMs: 60_000 } as const;

/**
 * Weather schedule (M37): spells of `spellMs`, cross-faded over `fadeMs`;
 * `maxDrops` caps the particles; `odds` is the per-season chance of each
 * weather for a spell (each row sums to 1; snow only in winter).
 */
export const WEATHER = {
  spellMs: 180_000,
  fadeMs: 20_000,
  maxDrops: 600,
  odds: {
    spring: { clear: 0.45, rain: 0.35, storm: 0.05, snow: 0, fog: 0.15 },
    summer: { clear: 0.6, rain: 0.15, storm: 0.2, snow: 0, fog: 0.05 },
    autumn: { clear: 0.3, rain: 0.3, storm: 0.05, snow: 0, fog: 0.35 },
    winter: { clear: 0.4, rain: 0, storm: 0, snow: 0.4, fog: 0.2 },
  },
} as const;

/**
 * Season colour grade targets (M37), all 0..1, mixed by the season blend
 * (src/game/seasonGrade.ts): `greenToAutumn` turns greens yellow-rust-brown,
 * `greenBoost` makes them lusher (spring), `snow` lays snow cover on grass,
 * `bare` darkens deciduous foliage toward grey-brown, `waterCold` cools water
 * to grey-blue. Summer is all zeros: today's picture.
 */
export const SEASON_GRADE = {
  spring: { greenToAutumn: 0, greenBoost: 1, snow: 0, bare: 0, waterCold: 0 },
  summer: { greenToAutumn: 0, greenBoost: 0, snow: 0, bare: 0, waterCold: 0 },
  autumn: { greenToAutumn: 1, greenBoost: 0, snow: 0, bare: 0.25, waterCold: 0 },
  winter: { greenToAutumn: 0, greenBoost: 0, snow: 1, bare: 0.7, waterCold: 1 },
} as const;

/**
 * Season shader look (M37, SeasonLightPipeline): colours as 0xRRGGBB albedo
 * (lit afterwards like any texel), noise scales in world px. Autumn foliage
 * picks along `autumn` (gold → orange → rust → brown) by world-space noise,
 * so neighbouring trees differ; autumn grass dries toward `dryGrass`;
 * `bark` is the bare deciduous crown; `blossom` the spring specks on
 * broadleaf crowns; `snow` the snow albedo, `snowShade` its cool edge.
 */
/** About the tree atlas size in px (trees.ts: 8 × 124 by 2 × 176): the season shader's fine noise in texels of the sprite. */
export const SEASON_TEX_SIZE = [992, 352] as const;

export const SEASON_LOOK = {
  autumn: [0xd9a521, 0xd2691c, 0xa53a17, 0x7a4a22],
  dryGrass: [0xa89a48, 0x8a8a3e],
  bark: 0x58524b,
  blossom: 0xf6dce4,
  snow: 0xe4e7ec,
  snowShade: 0xa3b3c9,
  /** Size of the autumn colour patches on the forest (a tree crown is ~50 px). */
  autumnPatchPx: 70,
  /** Size of the snow cover's noisy edge and bare patches on the ground. */
  snowEdgePx: 110,
  /** Size of the snow clumps on tree tiers. */
  snowClumpPx: 4,
  /** Water tints for `waterCold` (TerrainSurface): shallow and deep grey-blue. */
  coldShallow: 0x6f8a98,
  coldDeep: 0x223646,
} as const;

/**
 * Snow on roofs in winter (M37, src/iso/art/snowOverlayArt.ts): one
 * overlay per building silhouette, `scale` × the texture, at most `max`
 * kept (least recently used dropped first). Painting is resumable (one
 * face or one row per unit) and gets `paintBudgetMs` of each frame, at
 * least one unit, so winter arrives without a hitch. A face holds
 * snow from `minUp` (world-up cosine of its normal: 1 flat, ~0.5 steep);
 * `fullUp` and above it is fully covered, below it patchier. Ground plates
 * keep `groundCover` of it (trodden). Noise cells are `patchPx` overlay px;
 * `eaveLipPx` is the bright, thicker snow edge along a face's lower edges,
 * `ridgePx` the thinner snow at its upper edges. Colours as 0xRRGGBB albedo
 * (lit like the building): `color` in the sun, `shade` the cool side.
 */
export const SNOW_OVERLAY = {
  max: 24,
  scale: 0.5,
  paintBudgetMs: 1.5,
  minUp: 0.3,
  fullUp: 0.8,
  groundCover: 0.72,
  patchPx: 3.2,
  eaveLipPx: 1.6,
  ridgePx: 0.9,
  /** How strongly the roof cover's own detail (tile rows, shingles) shows through the snow. */
  detail: 0.45,
  color: 0xf2f5f9,
  shade: 0xb8c6da,
  edge: 0x9aaac2,
} as const;

/**
 * Weather effects (M37, src/game/weatherFx.ts and WeatherFxSystem): per
 * weather at full fade, `density` is the share of WEATHER.maxDrops alive,
 * `ambient` the light scale (LightManager.setAmbientScale), `veil` the
 * drifting fog veil's alpha, `wind` 0..1 (rain slant, snow drift, the wind
 * loop). Lightning: game time is cut into `slotMs` slots; a slot holds a
 * strike with chance `chance` × storm weight (none below `minStorm`), and
 * the thunder follows `thunderMs` later on the game clock (so at 2× speed
 * the gap halves, and it waits out a pause). The flash is a
 * full-view white overlay, `flashMs` long, at most `flashAlpha`.
 */
export const WEATHER_FX = {
  density: { clear: 0, rain: 0.55, storm: 1, snow: 0.6, fog: 0 },
  ambient: { clear: 1, rain: 0.88, storm: 0.78, snow: 0.95, fog: 0.9 },
  veil: { clear: 0, rain: 0.08, storm: 0.12, snow: 0.14, fog: 0.62 },
  wind: { clear: 0.12, rain: 0.35, storm: 1, snow: 0.45, fog: 0.04 },
  /** Veil colour by season (fog is frostier in winter, warmer in autumn). */
  veilTint: { spring: 0xd3d9d6, summer: 0xd8dad6, autumn: 0xcfc8bb, winter: 0xe1e7ee },
  lightning: {
    slotMs: 7_000,
    chance: 0.75,
    minStorm: 0.5,
    thunderMs: [600, 2_500],
    flashMs: 140,
    flashAlpha: 0.3,
    // The lit world brightens with the flash: light scale × (1 + flash alpha × lightBoost).
    lightBoost: 1.5,
  },
  /** Rain: streak life (ms), fall speed (screen px/s), slant at full wind (deg), splash share of the drops. */
  rain: { lifeMs: [360, 520], speed: [900, 1_200], slantDeg: 24, splashShare: 0.18 },
  /** Snow: flake life (ms), fall speed (screen px/s), sideways drift at full wind (px/s), sway amplitude (px/s). */
  snow: { lifeMs: [5_000, 7_500], speed: [34, 70], driftPx: 46, swayPx: 16 },
  /** Fog veil layers: texture scale and drift (screen px/s). */
  veilLayers: [
    { scale: 2.2, driftX: 7, driftY: 1.5, share: 0.6 },
    { scale: 3.4, driftX: -4.5, driftY: 0.8, share: 0.5 },
  ],
} as const;

/**
 * Weather particle textures (M37, src/iso/art/weatherArt.ts), all tiny
 * (< 0.3 MB together): sizes in texture px, colours 0xRRGGBB (unlit; the
 * veil is white and tinted at run time). The fog texture tiles seamlessly;
 * `fogCells` is its noise lattice per side, `fogOctaves` the noise layers.
 */
export const WEATHER_ART = {
  rain: { w: 3, h: 30, color: 0xd6e4f2, alpha: 0.55 },
  splash: { w: 12, h: 6, color: 0xe2ecf6, alpha: 0.55 },
  snow: { size: 14, color: 0xfbfdff, alpha: 0.95 },
  fog: { size: 256, fogCells: 4, fogOctaves: 4, alpha: 0.9 },
} as const;
export * from './visualWildlife';
export * from './visualTracks';
export * from './visualWind';
export * from './visualBuildings';
export * from './visualCarry';

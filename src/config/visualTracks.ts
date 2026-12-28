/**
 * M39 — view-only traces of movement (ship wakes, dust, snow prints). Numbers
 * only shape the look; they never touch gameplay.
 */
export const TRACKS = {
  /** Snow cover (0..1) from which the ground takes foot prints. */
  snowMin: 0.35,
  /** Life of one print, ms of game time. */
  lifeMs: 14000,
  /** Share of the life after which a print starts to fade. */
  fadeFrom: 0.55,
  /** Live prints at most. */
  max: 220,
  /**
   * Pool pressure (prints and wake marks): once a mark is older than this
   * share of its pool's cap (counted in later spawns), it fades out linearly to
   * 0 at the cap, so recycling the oldest always takes an already faded mark.
   */
  pressureFrom: 0.7,
  /** A step longer than this (tiles) is a teleport: no marks, the trail reseeds. */
  jumpTiles: 1.5,
  /** Extra margin (px) around the view inside which traces are made. */
  viewMarginPx: 64,
  /** Game time (ms) between two fog re-checks of all live marks (a new mark is checked at once). */
  fogRecheckMs: 250,
  /** Start alpha of a print. */
  alpha: 0.75,
  /** Walked distance (tiles) between two prints, per kind. */
  spacing: { foot: 0.32, hoof: 0.42, wheel: 0.26, deer: 0.36 },
  /** Sideways offset (px) of the alternating prints, per kind. */
  sidePx: { foot: 2.2, hoof: 3, wheel: 4.5, deer: 2 },
  wake: {
    /** Life of one wake mark, ms (short: the V stays a few hull lengths long). */
    lifeMs: 1250,
    /** Live wake marks at most. */
    max: 140,
    /** Distance (tiles) between two wake marks. */
    spacingTiles: 0.22,
    /**
     * Half-angle (degrees, on screen) the two foam arms open at behind the
     * stern. The arms drift sideways at the ship's own screen speed × tan of
     * this, so the V keeps its shape whatever the ship's speed (a Kelvin wake
     * is ~19.5°).
     */
    halfAngleDeg: 18,
    /** A foam arm widens by this (scale factor across; a third of it along) by the end of its life. */
    widen: 2.4,
    /** Bow spray puffs spawned per frame at most (a big fleet in view). */
    sprayMaxPerFrame: 8,
    /** Speed (tiles/s) at which a wake is fully bright. */
    refSpeed: 1.2,
    /** Alpha factor of a wake at standstill speed. */
    minAlpha: 0.45,
    tint: 0xf2f7fa,
    coldTint: 0xc9d6e0,
    /** Distance (tiles) between two spray puffs. */
    sprayEveryTiles: 0.3,
    /** Wake size per ship type. */
    size: { fishing_boat: 0.55, transport: 0.85, trade_ship: 0.85, galley: 0.95, frigate: 1.25 } as Readonly<
      Record<string, number>
    >,
    /** Distance (px) behind the hull where the wake starts. */
    sternPx: 10,
    /** Distance (px) in front of the hull where the bow wave sits. */
    bowPx: 12,
  },
  dust: {
    /** Distance (tiles) between two dust puffs. */
    everyTiles: 0.45,
    /** Dust puffs spawned per frame at most. */
    maxPerFrame: 12,
    tint: 0xd6be8c,
    snowTint: 0xf3f7fb,
  },
} as const;

/** M39 — view-only particles of work (chips, sparks, chaff, splashes). */
export const WORK_FX = {
  /** Real-time pause between two bursts of one worker, ms. */
  everyMs: 1200,
  /** Bursts per frame at most. */
  maxPerFrame: 6,
  /** Pause between scans for a worker's node, ms. */
  nodeScanMs: 500,
  /** Frame of `workPose` that is the tool's down-stroke. */
  strikeFrame: 2,
  counts: { wood: 3, stone: 3, leaf: 2, chaff: 2, splash: 3 },
  /** Extra sparks on a gold strike. */
  goldSparks: 1,
  /** Initial lift (px) per look. */
  liftPx: { wood: 7, stone: 2, leaf: 3, chaff: 2, splash: 0 },
  /** Reach (px) of the tool from the worker towards the node. */
  reachPx: 9,
} as const;

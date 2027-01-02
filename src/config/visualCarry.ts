/**
 * M42 — view-only weight and aftermath: the loads villagers and fishing boats
 * carry, and the remains fallen land units leave. Numbers only shape the look;
 * they never touch gameplay.
 */

/** One painted heading slot (SE, E, NE, N, NW) of a villager's load. */
export interface VillagerLoadSlot {
  /** World px from the feet (sprite origin) to the load's anchor; mirrored on flip. */
  readonly dx: number;
  /** World px from the feet to the load's anchor (negative is up). */
  readonly dy: number;
  /** Drawn just behind the body (true) or just in front of it. */
  readonly behind: boolean;
  /** Which painted view of the load fits the heading. */
  readonly view: 'across' | 'along';
}

/** One painted heading slot of a fishing boat's catch (from the hull's waterline point). */
export interface BoatLoadSlot {
  readonly dx: number;
  readonly dy: number;
}

export const LOADS = {
  /** Texture key of the load strip. */
  key: 'load_items',
  /** One strip cell, world px (painted at ART_SCALE). */
  cell: { w: 16, h: 14 },
  /** Share of the capacity above which the big look shows. */
  bigFrom: 0.5,
  /** Vertical origin of a load image inside its cell (0 top, 1 bottom). */
  originY: 0.78,
  /** Depth offset from the body when the load is in front of it. */
  depthFront: 0.0002,
  /** Depth offset from the body when the load is behind it. */
  depthBehind: -0.00005,
  /** Upward bob (world px) per walk frame, so the load rides the stride. */
  walkBobPx: [0, 0.6, 1, 0, 0.6, 1],
  /** Peak sway (rad) of the load over one walk cycle. */
  walkTiltRad: 0.05,
  /** Villager load placement per painted heading slot (SE, E, NE, N, NW). */
  villager: [
    { dx: -6, dy: -12, behind: true, view: 'across' },
    { dx: -6, dy: -12, behind: true, view: 'along' },
    { dx: -3, dy: -11, behind: false, view: 'along' },
    { dx: 0, dy: -10, behind: false, view: 'across' },
    { dx: 3, dy: -11, behind: false, view: 'along' },
  ] as readonly VillagerLoadSlot[],
  /** Fishing boat catch placement per painted heading slot (on deck, always in front). */
  boat: [
    { dx: 3, dy: -3 },
    { dx: 5, dy: -3 },
    { dx: 3, dy: -4 },
    { dx: 0, dy: -4 },
    { dx: -3, dy: -4 },
  ] as readonly BoatLoadSlot[],
} as const;

export const REMAINS = {
  /** Game ms a corpse lies at full strength before it starts to fade. */
  lifeMs: 60000,
  /** Game ms of the fade to nothing. */
  fadeMs: 4000,
  /** Solid corpses at most; each one past it starts the oldest solid one's fade now. */
  max: 60,
  /** Corpses at most (fading included); past it the oldest is dropped at once. */
  hardMax: 90,
  /** Tint of a corpse's body (darker and greyer than the living, so it reads as fallen; tuned in the browser). */
  tint: 0x9a9288,
  /** Brightness factor of the team colour on a corpse. */
  teamDarken: 0.55,
  /** Depth just below the dying body, so the corpse appears under it. */
  depthBelow: 0.05,
  /** Game ms between two fog re-checks of all corpses. */
  fogRecheckMs: 250,
  /** Extra margin (px) around the view inside which corpses are shown. */
  viewMarginPx: 96,
} as const;

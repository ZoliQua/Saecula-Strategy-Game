import type { ResourceType } from '../types';

/** The canvas cursor: what a command on the hovered tile would do. */
export type CursorKind = 'default' | 'move' | 'gatherWood' | 'gatherGold' | 'gatherFood' | 'build' | 'attack' | 'convert' | 'board' | 'unload' | 'trade' | 'forbidden';
export const CURSOR_KINDS: readonly CursorKind[] = ['default', 'move', 'gatherWood', 'gatherGold', 'gatherFood', 'build', 'attack', 'convert', 'board', 'unload', 'trade', 'forbidden'];

/** One selected own unit, by what it can do with a target. */
export interface CursorUnit {
  readonly attacks: boolean;
  /** It may work the hovered resource (a villager on land, a fishing boat on a fish school, M14). */
  readonly gathers: boolean;
  /** It builds (villagers); absent: same as `gathers` (older callers). */
  readonly builds?: boolean;
  /** A monk that may convert now (not recharging, M11). */
  readonly converts?: boolean;
  /** A land unit that may board an own transport (M14); absent: true for a non-ship. */
  readonly boards?: boolean;
  /** A transport with cargo aboard (M14). */
  readonly unloads?: boolean;
  /** A trade cart or trade ship (M17). */
  readonly trades?: boolean;
}

export interface CursorContext {
  /** A building is being placed. */
  readonly placing: boolean;
  /** The selected own units (a selected building changes the cursor only through `rally`). */
  readonly units: readonly CursorUnit[];
  /** The hovered tile's target under OrderIssuer's rule (resolveOrderTarget). */
  readonly target: {
    readonly kind: 'enemy' | 'ownSite' | 'repair' | 'ownTransport' | 'resource' | 'tradePost' | 'none';
    readonly resource?: ResourceType;
    readonly convertible?: boolean;
    /** A trade post the trader may set a route to (M17, checkTradeRoute passes). */
    readonly tradeValid?: boolean;
  };
  /** Whether the hovered tile is passable; null when the pointer is off the map. */
  readonly passable: boolean | null;
  /** Whether the hovered tile is walkable land (a loaded transport unloads there, M14). */
  readonly land?: boolean;
  /** An own finished trainer is selected (M25): with no unit selected, a command sets its rally point. */
  readonly rally?: boolean;
}

const GATHER: Readonly<Record<ResourceType, CursorKind>> = { wood: 'gatherWood', gold: 'gatherGold', food: 'gatherFood' };

/**
 * The cursor for a command on the hovered tile, matching what
 * OrderIssuer would order: an enemy → attack if any selected unit
 * attacks, else convert if a ready monk is selected and the enemy is a
 * convertible unit (M11); an own unfinished building, or a damaged own or
 * allied one (repair, M18) → build if a villager is selected; a resource node → that resource's gather kind for
 * villagers; an own transport → board for land units (M14); walkable land
 * → unload for a loaded transport (M14). Otherwise the units would just move there: forbidden on
 * an impassable tile, else move. No own unit, placement mode or off the
 * map: the default cursor. A selected own trainer and no unit (M25): move, the rally point's cursor.
 */
export function cursorFor(ctx: CursorContext): CursorKind {
  if (ctx.placing || ctx.passable === null) return 'default';
  if (ctx.units.length === 0) return ctx.rally ? 'move' : 'default';
  const gatherers = ctx.units.some((u) => u.gathers);
  const builders = ctx.units.some((u) => u.builds ?? u.gathers);
  const { kind, resource } = ctx.target;
  if (kind === 'enemy' && ctx.units.some((u) => u.attacks)) return 'attack';
  if (kind === 'enemy' && ctx.target.convertible && ctx.units.some((u) => u.converts)) return 'convert';
  // Help-build a foundation, or repair a damaged own / allied building (M18): the same hammer.
  if ((kind === 'ownSite' || kind === 'repair') && builders) return 'build';
  if (kind === 'resource' && gatherers && resource) return GATHER[resource];
  // A route to a market / dock the trader may trade with (M17); a refused one falls through (forbidden on the building).
  if (kind === 'tradePost' && ctx.target.tradeValid && ctx.units.some((u) => u.trades)) return 'trade';
  if (kind === 'ownTransport' && ctx.units.some((u) => u.boards ?? true)) return 'board';
  // A loaded transport sent onto land unloads there, whatever stands on the tile (as OrderIssuer orders it).
  if (ctx.land && ctx.units.some((u) => u.unloads)) return 'unload';
  return ctx.passable ? 'move' : 'forbidden';
}

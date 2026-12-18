import { CONTROL_GROUPS } from '../../config/constants';
import type { Entity } from '../../ecs/components';
import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import type { EcsWorld } from '../../ecs/world';
import type { TileCoord } from '../../iso/coordinates';
import { KEY_ACTIONS } from '../../ui/keymap';
import { settingsStore } from '../../ui/settings';
import type { CameraController } from '../systems/CameraController';
import { isTyping } from '../systems/KeyState';
import { domModalOpen, type KeyActionHost, type KeyActionOptions } from './KeyActions';

/**
 * The human's control groups (M25): UI state, never saved. A group holds
 * entity references; a member that leaves the world (killed, boarded a
 * transport, demolished) drops out for good, and one that is dying or no
 * longer the human's (converted) is filtered out when read.
 */
export class ControlGroups {
  private readonly groups = new Map<number, Entity[]>();

  constructor(
    private readonly world: EcsWorld,
    private readonly humanId: number,
  ) {}

  /** Whether `e` may sit in a group: in the world, the human's own unit or building, alive. */
  private valid(e: Entity): boolean {
    return this.world.has(e) && !e.dying && e.owner?.playerId === this.humanId && !!(e.unit || e.building) && !!e.selectable;
  }

  /** Drops `e` from every group (it left the world). */
  forget(e: Entity): void {
    for (const [n, members] of this.groups) {
      const i = members.indexOf(e);
      if (i >= 0) this.groups.set(n, members.filter((m) => m !== e));
    }
  }

  /** Group `n` becomes the valid part of `entities` (overwrites). */
  save(n: number, entities: readonly Entity[]): void {
    this.groups.set(n, entities.filter((e) => this.valid(e)));
  }

  /** Adds the valid part of `entities` to group `n`, without duplicates. */
  add(n: number, entities: readonly Entity[]): void {
    const members = this.members(n);
    for (const e of entities) if (this.valid(e) && !members.includes(e)) members.push(e);
    this.groups.set(n, members);
  }

  /** Group `n`'s current members (invalid ones pruned). */
  members(n: number): Entity[] {
    const kept = (this.groups.get(n) ?? []).filter((e) => this.valid(e));
    this.groups.set(n, kept);
    return [...kept];
  }

  /** The mean tile of group `n` (a building counts at its footprint's middle); null when empty. */
  centre(n: number): TileCoord | null {
    const members = this.members(n);
    if (members.length === 0) return null;
    let tx = 0;
    let ty = 0;
    for (const e of members) {
      const fp = e.building?.footprint;
      tx += (e.position?.tx ?? 0) + (fp ? (fp.width - 1) / 2 : 0);
      ty += (e.position?.ty ?? 0) + (fp ? (fp.height - 1) / 2 : 0);
    }
    return { tx: tx / members.length, ty: ty / members.length };
  }
}

export interface ControlGroupDeps {
  readonly world: EcsWorld;
  readonly selection: Pick<SelectionSystem, 'getAllSelected' | 'selectIds'>;
  readonly camera: Pick<CameraController, 'centerOnTile'>;
  readonly humanId: number;
  /** A recall selected something (the select sound). */
  readonly onRecall?: () => void;
}

export interface ControlGroupOptions extends KeyActionOptions {
  /** Clock for the double tap (default performance.now). */
  readonly now?: () => number;
}

/** The group number of a main-row digit code (Digit1..Digit9), else null. */
function groupOf(code: string): number | null {
  const m = /^Digit([1-9])$/.exec(code);
  const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= CONTROL_GROUPS.count ? n : null;
}

/**
 * Wires the control group keys: Ctrl+digit saves the selection's own
 * units and buildings, Shift+digit adds them, the digit recalls the group
 * (replacing the selection), and the same digit again within
 * `CONTROL_GROUPS.doubleTapMs` centres the camera on it. Mirrors
 * onKeyAction's guards (typing, modal, paused scene, handled presses);
 * Cmd / Alt presses stay the browser's, repeats are ignored, and a digit
 * bound to a remappable action stays that action's. Unwired on scene
 * shutdown, or by the returned function.
 */
export function wireControlGroups(scene: KeyActionHost, d: ControlGroupDeps, options: ControlGroupOptions = {}): () => void {
  const target = options.target ?? window;
  const store = options.store ?? settingsStore;
  const modalOpen = options.modalOpen ?? domModalOpen;
  const now = options.now ?? (() => performance.now());
  const groups = new ControlGroups(d.world, d.humanId);
  let lastRecall: { n: number; at: number; ids: string } | null = null;
  /** The current selection's ids, as a key (a double tap needs the recalled group still selected). */
  const selectionKey = (): string => d.selection.getAllSelected().map((e) => e.id).join(',');

  const recall = (n: number): void => {
    const members = groups.members(n);
    if (members.length === 0) {
      lastRecall = null;
      return;
    }
    const at = now();
    // A double tap: the same digit again in time, with the recalled group still the selection (a mouse pick in between resets it).
    const doubleTap = lastRecall !== null && lastRecall.n === n && at - lastRecall.at <= CONTROL_GROUPS.doubleTapMs && lastRecall.ids === selectionKey();
    const ids = members.flatMap((e) => (e.id === undefined ? [] : [e.id]));
    if (d.selection.selectIds(ids) > 0) d.onRecall?.();
    if (doubleTap) {
      const c = groups.centre(n);
      if (c) d.camera.centerOnTile(c);
      lastRecall = null;
    } else lastRecall = { n, at, ids: selectionKey() };
  };

  const onKeyDown = (raw: Event): void => {
    const e = raw as KeyboardEvent;
    const n = groupOf(e.code);
    if (n === null) return;
    if (e.defaultPrevented || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return;
    if (!scene.sys.isActive() || modalOpen()) return;
    const keys = store.getState().keys;
    if (KEY_ACTIONS.some((a) => keys[a].code === e.code)) return;
    e.preventDefault();
    if (e.ctrlKey) {
      groups.save(n, d.selection.getAllSelected());
      lastRecall = null;
    } else if (e.shiftKey) {
      groups.add(n, d.selection.getAllSelected());
      lastRecall = null;
    } else recall(n);
  };

  target.addEventListener('keydown', onKeyDown);
  const unsubscribe = d.world.onEntityRemoved.subscribe((e) => groups.forget(e));
  let wired = true;
  const off = (): void => {
    if (!wired) return;
    wired = false;
    target.removeEventListener('keydown', onKeyDown);
    unsubscribe();
  };
  scene.events.once('shutdown', off);
  return off;
}

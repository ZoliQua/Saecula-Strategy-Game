import { COMMAND_HOTKEYS, CONTROL_GROUPS, TRAIN_BATCH } from '../../config/constants';
import { hu } from '../../i18n/hu';
import { commandHotkeys, hotkeyLabel } from '../commandHotkeys';
import { KEY_ACTIONS, keysHint, PAN_ACTIONS, type CommandAction, type KeyAction, type KeyBindings } from '../keymap';
import type { ControlSettings } from '../settings';

export type GuideGroupId = 'camera' | 'selection' | 'orders' | 'build' | 'panels';
export const GUIDE_GROUP_IDS: readonly GuideGroupId[] = ['camera', 'selection', 'orders', 'build', 'panels'];

/** One line of the card: the key(s) or gesture(s) that do it ("or" between them) and what it does. */
export interface GuideRow {
  readonly keys: readonly string[];
  readonly label: string;
  /** The remappable actions this line shows (each one appears on exactly one line of the card). */
  readonly actions: readonly KeyAction[];
}

export interface GuideGroup {
  readonly id: GuideGroupId;
  readonly title: string;
  readonly rows: readonly GuideRow[];
}

const K = hu.keyGuide.keys;
const R = hu.keyGuide.rows;

const fixed = (keys: readonly string[], label: string): GuideRow => ({ keys, label, actions: [] });

/** A remappable command's line: its current key (and a fixed second key, e.g. ⌫ for deletion) with its settings name. */
function command(keys: KeyBindings, action: CommandAction): GuideRow {
  const second = hu.settings.secondaryKeys[action];
  return { keys: second ? [keys[action].label, second] : [keys[action].label], label: hu.settings.actions[action], actions: [action] };
}

/**
 * The controls overview (M33): every key and mouse gesture of a match,
 * grouped, from the player's current bindings and command gesture. The
 * command panel line leaves out letters bound to any action (M30); with
 * the gesture 'none' only the right button gives a command.
 */
export function keyGuide(keys: KeyBindings, controls: Pick<ControlSettings, 'commandGesture' | 'scrollMode'>): GuideGroup[] {
  const mod = hu.settings.gestureKey[controls.commandGesture];
  const orderKeys = mod === null ? [K.rightClick] : [K.rightClick, K.gestureClick(mod)];
  // Every bound key, as the command panel counts them (CommandPanel: a pan key on E also takes E's place).
  const bound = new Set(KEY_ACTIONS.map((a) => keys[a].code));
  const panelKeys = commandHotkeys(COMMAND_HOTKEYS.length, bound)
    .filter((c): c is string => c !== null)
    .map(hotkeyLabel);

  const rows: Record<GuideGroupId, GuideRow[]> = {
    camera: [
      { keys: [keysHint(keys)], label: R.pan, actions: PAN_ACTIONS },
      fixed([K.arrows], R.arrows),
      fixed([K.edge], R.edge),
      fixed([K.wheel], hu.settings.scrollHint[controls.scrollMode]),
      fixed([K.minimap], R.minimap),
      command(keys, 'home'),
      command(keys, 'alertJump'),
    ],
    selection: [
      fixed([K.click], R.select),
      fixed([K.drag], R.drag),
      fixed([K.shiftDrag], R.shiftDrag),
      fixed([K.doubleClick], R.doubleClick),
      fixed([K.shiftDoubleClick], R.shiftDoubleClick),
      fixed([K.groupSave(CONTROL_GROUPS.count)], R.groupSave),
      fixed([K.groupAdd(CONTROL_GROUPS.count)], R.groupAdd),
      fixed([K.groupRecall(CONTROL_GROUPS.count)], R.groupRecall),
      command(keys, 'idleVillager'),
      fixed([K.shiftKey(keys.idleVillager.label)], R.idleFighter),
    ],
    orders: [
      fixed(orderKeys, R.order),
      fixed([K.shiftOrder], R.shiftOrder),
      command(keys, 'attackMove'),
      command(keys, 'patrol'),
      command(keys, 'stop'),
      command(keys, 'deleteBuilding'),
    ],
    build: [
      ...(panelKeys.length > 0 ? [fixed([panelKeys.join(' ')], R.panel)] : []),
      fixed([K.shiftTrain], R.shiftTrain(TRAIN_BATCH.size)),
      fixed([K.shiftPlace], R.shiftPlace),
      fixed([K.wallDrag], R.wallDrag),
      fixed([K.queueClick], R.queueClick),
      fixed([K.shiftQueueClick], R.shiftQueueClick),
      fixed([K.esc], R.cancelPlace),
    ],
    panels: [
      command(keys, 'scorePanel'),
      command(keys, 'villagerPanel'),
      command(keys, 'techTree'),
      command(keys, 'speed'),
      fixed([K.esc], R.pause),
    ],
  };
  return GUIDE_GROUP_IDS.map((id) => ({ id, title: hu.keyGuide.groups[id], rows: rows[id] }));
}

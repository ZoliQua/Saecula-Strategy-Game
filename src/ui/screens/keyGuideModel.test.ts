import { describe, expect, it } from 'vitest';
import { CONTROL_GROUPS, TRAIN_BATCH } from '../../config/constants';
import { hu } from '../../i18n/hu';
import { DEFAULT_KEYS, KEY_ACTIONS, rebind, type KeyBindings } from '../keymap';
import { GUIDE_GROUP_IDS, keyGuide } from './keyGuideModel';

const CTRL = { commandGesture: 'ctrl', scrollMode: 'auto' } as const;
const rows = (g: ReturnType<typeof keyGuide>) => g.flatMap((x) => x.rows);
const rowFor = (g: ReturnType<typeof keyGuide>, label: string) => rows(g).find((r) => r.label === label);
function bind(keys: KeyBindings, action: (typeof KEY_ACTIONS)[number], code: string, label: string): KeyBindings {
  const r = rebind(keys, action, { code, label });
  if (!r.ok) throw new Error('rebind refused');
  return r.keys;
}

describe('keyGuide (M33)', () => {
  it('has the five groups in order, with their Hungarian titles', () => {
    const g = keyGuide(DEFAULT_KEYS, CTRL);
    expect(g.map((x) => x.id)).toEqual([...GUIDE_GROUP_IDS]);
    expect(g.map((x) => x.title)).toEqual(GUIDE_GROUP_IDS.map((id) => hu.keyGuide.groups[id]));
    for (const group of g) expect(group.rows.length).toBeGreaterThan(0);
  });

  it('lists every remappable action exactly once', () => {
    const shown = rows(keyGuide(DEFAULT_KEYS, CTRL)).flatMap((r) => r.actions);
    expect([...shown].sort()).toEqual([...KEY_ACTIONS].sort());
  });

  it('every line has keys and a label', () => {
    for (const r of rows(keyGuide(DEFAULT_KEYS, CTRL))) {
      expect(r.label.trim()).not.toBe('');
      expect(r.keys.length).toBeGreaterThan(0);
      for (const k of r.keys) expect(k.trim()).not.toBe('');
    }
  });

  it('shows the default keys, deletion with its fixed second key', () => {
    const g = keyGuide(DEFAULT_KEYS, CTRL);
    expect(rowFor(g, hu.settings.actions.speed)?.keys).toEqual([',']);
    expect(rowFor(g, hu.settings.actions.deleteBuilding)?.keys).toEqual(['Delete', '⌫']);
    expect(rowFor(g, hu.keyGuide.rows.pan)?.keys).toEqual(['WASD']);
  });

  it('follows a rebinding', () => {
    const keys = bind(DEFAULT_KEYS, 'stop', 'KeyY', 'Y');
    expect(rowFor(keyGuide(keys, CTRL), hu.settings.actions.stop)?.keys).toEqual(['Y']);
  });

  it('names the command gesture, and only the right button with none', () => {
    const order = hu.keyGuide.rows.order;
    expect(rowFor(keyGuide(DEFAULT_KEYS, CTRL), order)?.keys).toEqual([hu.keyGuide.keys.rightClick, 'Ctrl+klikk']);
    expect(rowFor(keyGuide(DEFAULT_KEYS, { ...CTRL, commandGesture: 'meta' }), order)?.keys).toEqual([hu.keyGuide.keys.rightClick, 'Cmd+klikk']);
    expect(rowFor(keyGuide(DEFAULT_KEYS, { ...CTRL, commandGesture: 'alt' }), order)?.keys).toEqual([hu.keyGuide.keys.rightClick, 'Alt+klikk']);
    expect(rowFor(keyGuide(DEFAULT_KEYS, { ...CTRL, commandGesture: 'none' }), order)?.keys).toEqual([hu.keyGuide.keys.rightClick]);
  });

  it('describes the wheel by the scroll mode', () => {
    for (const mode of ['auto', 'zoom', 'pan'] as const) {
      const g = keyGuide(DEFAULT_KEYS, { ...CTRL, scrollMode: mode });
      expect(rows(g).some((r) => r.keys[0] === hu.keyGuide.keys.wheel && r.label === hu.settings.scrollHint[mode])).toBe(true);
    }
  });

  it('lists the command panel letters, without one bound to an action', () => {
    const panel = (k: KeyBindings) => rowFor(keyGuide(k, CTRL), hu.keyGuide.rows.panel)?.keys[0];
    expect(panel(DEFAULT_KEYS)).toBe('E R F G C B U I O J K L N M');
    expect(panel(bind(DEFAULT_KEYS, 'stop', 'KeyE', 'E'))).toBe('R F G C B U I O J K L N M');
  });

  it('covers edge pan, the minimap and the wall line; group keys from the constant', () => {
    const g = keyGuide(DEFAULT_KEYS, CTRL);
    const K = hu.keyGuide.keys;
    for (const k of [K.edge, K.minimap, K.wallDrag, K.groupRecall(CONTROL_GROUPS.count)]) expect(rows(g).some((r) => r.keys.includes(k))).toBe(true);
    expect(K.groupRecall(CONTROL_GROUPS.count)).toBe('1–9');
  });

  it('names the batch size from the constant', () => {
    expect(rowFor(keyGuide(DEFAULT_KEYS, CTRL), hu.keyGuide.rows.shiftTrain(TRAIN_BATCH.size))).toBeDefined();
  });

  it('shows Shift with the idle villager key for idle fighters (M35), following a rebinding', () => {
    expect(rowFor(keyGuide(DEFAULT_KEYS, CTRL), hu.keyGuide.rows.idleFighter)?.keys).toEqual(['Shift+.']);
    const keys = bind(DEFAULT_KEYS, 'idleVillager', 'KeyY', 'Y');
    expect(rowFor(keyGuide(keys, CTRL), hu.keyGuide.rows.idleFighter)?.keys).toEqual(['Shift+Y']);
  });
});

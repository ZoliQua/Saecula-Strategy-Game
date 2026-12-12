import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { ALERTS } from '../../config/constants';
import type { TileCoord } from '../../iso/coordinates';
import { hu } from '../../i18n/hu';
import { createSettingsStore } from '../../ui/settings';
import { createUiStore } from '../../ui/store';
import type { KeyActionHost } from './KeyActions';
import { wireAlertJump } from './alertJump';

type Listener = (e: unknown) => void;

function setup(opts: { modal?: boolean } = {}) {
  const ui = createUiStore();
  const centred: TileCoord[] = [];
  const notices: string[] = [];
  const listeners = new Set<Listener>();
  const events = new EventEmitter();
  let now = 0;
  const target = {
    addEventListener: (_t: string, fn: Listener) => void listeners.add(fn),
    removeEventListener: (_t: string, fn: Listener) => void listeners.delete(fn),
  };
  const host: KeyActionHost = { sys: { isActive: () => true }, events: { once: (e, fn) => void events.once(e, fn) } };
  const store = createSettingsStore(null);
  wireAlertJump(
    host,
    { camera: { centerOnTile: (t) => void centred.push(t) }, ui, now: () => now, notice: (m) => void notices.push(m) },
    { target, store, modalOpen: () => opts.modal === true },
  );
  const press = (code = 'KeyZ', extra: Record<string, unknown> = {}) => {
    const ev = { code, key: 'z', repeat: false, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, preventDefault: () => undefined, ...extra };
    for (const fn of [...listeners]) fn(ev);
  };
  const alert = (tx: number, ty: number, atMs: number) => ui.getState().pushAlert({ at: { tx, ty }, atMs, building: false });
  return { centred, notices, press, alert, store, setNow: (ms: number) => (now = ms) };
}

describe('alert jump key (M29)', () => {
  it('with no recent alert, a notice and no camera move', () => {
    const t = setup();
    t.press();
    expect(t.centred).toEqual([]);
    expect(t.notices).toEqual([hu.hud.noRecentAlert]);
  });

  it('presses centre the camera on the newest alert, then older ones, wrapping; a building centre rounds to a tile', () => {
    const t = setup();
    t.alert(10, 10, 0);
    t.alert(40.5, 20.5, 1000);
    t.setNow(2000);
    t.press();
    t.press();
    t.press();
    expect(t.centred).toEqual([{ tx: 41, ty: 21 }, { tx: 10, ty: 10 }, { tx: 41, ty: 21 }]);
  });

  it('an alert older than keepMs is not jumped to', () => {
    const t = setup();
    t.alert(10, 10, 0);
    t.setNow(ALERTS.keepMs);
    t.press();
    expect(t.centred).toEqual([]);
    expect(t.notices).toEqual([hu.hud.noRecentAlert]);
  });

  it('a repeat, a modifier or an open modal card does nothing; a rebind applies at once', () => {
    const t = setup({ modal: true });
    t.alert(10, 10, 0);
    t.press();
    expect(t.centred).toEqual([]);
    const u = setup();
    u.alert(10, 10, 0);
    u.press('KeyZ', { repeat: true });
    u.press('KeyZ', { ctrlKey: true });
    expect(u.centred).toEqual([]);
    u.store.getState().rebind('alertJump', { code: 'KeyJ', label: 'J' });
    u.press('KeyZ');
    expect(u.centred).toEqual([]);
    u.press('KeyJ');
    expect(u.centred).toEqual([{ tx: 10, ty: 10 }]);
  });
});

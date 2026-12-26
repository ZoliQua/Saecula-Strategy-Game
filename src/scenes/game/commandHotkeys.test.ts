import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createSettingsStore } from '../../ui/settings';
import type { KeyActionHost } from './KeyActions';
import { wireCommandHotkeys } from './commandHotkeys';

type Listener = (e: unknown) => void;

function setup(opts: { modal?: boolean; active?: boolean; down?: () => boolean; panel?: (code: string) => boolean; store?: ReturnType<typeof createSettingsStore> } = {}) {
  const pressed: string[] = [];
  const shifts: boolean[] = [];
  const listeners = new Set<Listener>();
  const events = new EventEmitter();
  const target = {
    addEventListener: (_t: string, fn: Listener) => void listeners.add(fn),
    removeEventListener: (_t: string, fn: Listener) => void listeners.delete(fn),
  };
  const host: KeyActionHost = { sys: { isActive: () => opts.active !== false }, events: { once: (e, fn) => void events.once(e, fn) } };
  const off = wireCommandHotkeys(host, (code, shift) => (pressed.push(code), shifts.push(shift), opts.panel?.(code) ?? true), {
    target,
    store: opts.store ?? createSettingsStore(null),
    modalOpen: () => opts.modal === true,
    ...(opts.down ? { pointerDown: opts.down } : {}),
  });
  const press = (code: string, extra: Record<string, unknown> = {}) => {
    let prevented = false;
    const ev = { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, defaultPrevented: false, target: null, preventDefault: () => void (prevented = true), ...extra };
    for (const fn of [...listeners]) fn(ev);
    return prevented;
  };
  return { pressed, shifts, press, off, events, listeners };
}

describe('command hotkey wiring (M30)', () => {
  it('a row key reaches the panel and is taken from the browser; other keys do not', () => {
    const t = setup();
    expect(t.press('KeyE')).toBe(true);
    expect(t.press('KeyW')).toBe(false);
    expect(t.press('Digit1')).toBe(false);
    expect(t.pressed).toEqual(['KeyE']);
  });

  it('Shift rides along to the panel (M32 batch training)', () => {
    const t = setup();
    t.press('KeyE');
    t.press('KeyE', { shiftKey: true });
    expect(t.pressed).toEqual(['KeyE', 'KeyE']);
    expect(t.shifts).toEqual([false, true]);
  });

  it('Shift is no block (it rides along); Ctrl, Cmd, Alt, typing, a handled key and repeats are skipped', () => {
    const t = setup();
    t.press('KeyR', { shiftKey: true });
    t.press('KeyR', { ctrlKey: true });
    t.press('KeyR', { metaKey: true });
    t.press('KeyR', { altKey: true });
    t.press('KeyR', { defaultPrevented: true });
    t.press('KeyR', { repeat: true });
    t.press('KeyR', { target: { tagName: 'INPUT' } });
    expect(t.pressed).toEqual(['KeyR']);
  });

  it('nothing under a modal card or while the scene is paused', () => {
    const a = setup({ modal: true });
    a.press('KeyE');
    const b = setup({ active: false });
    b.press('KeyE');
    expect([...a.pressed, ...b.pressed]).toEqual([]);
  });

  it('a row key bound to a command is left to the command (not taken, not pressed)', () => {
    const store = createSettingsStore(null);
    store.getState().rebind('stop', { code: 'KeyE', label: 'E' });
    const t = setup({ store });
    expect(store.getState().keys.stop.code).toBe('KeyE');
    expect(t.press('KeyE')).toBe(false);
    expect(t.press('KeyX')).toBe(false);
    expect(t.pressed).toEqual([]);
  });

  it('nothing while a mouse button is held (box drag, wall line)', () => {
    let down = true;
    const t = setup({ down: () => down });
    expect(t.press('KeyE')).toBe(false);
    down = false;
    expect(t.press('KeyE')).toBe(true);
    expect(t.pressed).toEqual(['KeyE']);
  });

  it('a key no shown button holds is not taken from the browser', () => {
    const t = setup({ panel: (code) => code === 'KeyE' });
    expect(t.press('KeyM')).toBe(false);
    expect(t.press('KeyE')).toBe(true);
    expect(t.press('KeyE', { repeat: true })).toBe(false);
  });

  it('is unwired on shutdown', () => {
    const t = setup();
    t.events.emit('shutdown');
    expect(t.listeners.size).toBe(0);
  });
});

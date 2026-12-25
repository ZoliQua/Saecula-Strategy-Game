import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createSettingsStore } from '../../ui/settings';
import type { KeyActionHost } from './KeyActions';
import { wireSpeedKey } from './speedKey';

type Listener = (e: unknown) => void;

function setup(opts: { modal?: boolean } = {}) {
  const sent: string[] = [];
  const listeners = new Set<Listener>();
  const events = new EventEmitter();
  const target = {
    addEventListener: (_t: string, fn: Listener) => void listeners.add(fn),
    removeEventListener: (_t: string, fn: Listener) => void listeners.delete(fn),
  };
  const host: KeyActionHost = { sys: { isActive: () => true }, events: { once: (e, fn) => void events.once(e, fn) } };
  const store = createSettingsStore(null);
  const off = wireSpeedKey(host, (c) => void sent.push(c.type), { target, store, modalOpen: () => opts.modal === true });
  const press = (code = 'Comma', extra: Record<string, unknown> = {}) => {
    const ev = { code, key: ',', repeat: false, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, preventDefault: () => undefined, ...extra };
    for (const fn of [...listeners]) fn(ev);
  };
  return { sent, press, store, off };
}

describe('speed key (M31)', () => {
  it('each press asks for the next speed, the same command as the HUD chip', () => {
    const t = setup();
    t.press();
    t.press();
    expect(t.sent).toEqual(['cycle-speed', 'cycle-speed']);
  });

  it('a held key repeating does not step again', () => {
    const t = setup();
    t.press('Comma', { repeat: true });
    expect(t.sent).toEqual([]);
  });

  it('no effect under a modal card, with a modifier, or on another key', () => {
    const m = setup({ modal: true });
    m.press();
    expect(m.sent).toEqual([]);
    const t = setup();
    t.press('Comma', { ctrlKey: true });
    t.press('Period');
    expect(t.sent).toEqual([]);
  });

  it('follows a rebinding, and the returned function unwires it', () => {
    const t = setup();
    expect(t.store.getState().rebind('speed', { code: 'KeyY', label: 'Y' }).ok).toBe(true);
    t.press('Comma');
    t.press('KeyY');
    expect(t.sent).toEqual(['cycle-speed']);
    t.off();
    t.press('KeyY');
    expect(t.sent).toEqual(['cycle-speed']);
  });
});

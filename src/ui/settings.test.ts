import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KEYS, rebind, validBindings } from './keymap';
import { createSettingsStore, DEFAULT_SETTINGS, loadSettings, saveSettings, SETTINGS_KEY } from './settings';

const memory = (blob: string | null = null) => {
  const data = new Map<string, string>();
  if (blob !== null) data.set(SETTINGS_KEY, blob);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('settings', () => {
  it('missing blob → defaults', () => {
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("'{' → defaults", () => {
    expect(loadSettings(memory('{'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memory('"x"'))).toEqual(DEFAULT_SETTINGS);
  });

  it('volume 250 → clamped 100', () => {
    const s = loadSettings(memory(JSON.stringify({ volume: { master: 250, music: -4, sfx: 33.6 } })));
    expect(s.volume).toEqual({ master: 100, music: 0, sfx: 34, notifications: 80 });
  });

  it('partial blob keeps given fields and fills the rest', () => {
    const s = loadSettings(memory(JSON.stringify({ muted: true, keys: { panUp: { code: 'KeyI', label: 'I' } } })));
    expect(s.muted).toBe(true);
    expect(s.volume).toEqual(DEFAULT_SETTINGS.volume);
    expect(s.keys).toEqual({ ...DEFAULT_KEYS, panUp: { code: 'KeyI', label: 'I' } });
  });

  it('getItem throws → defaults, no throw', () => {
    const storage = {
      getItem: (): string | null => {
        throw new Error('denied');
      },
    };
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('setItem throws → saveSettings false, store still updates', () => {
    const storage = {
      getItem: () => null,
      setItem: (): void => {
        throw new Error('quota');
      },
    };
    expect(saveSettings(storage, DEFAULT_SETTINGS)).toBe(false);
    const store = createSettingsStore(storage);
    store.getState().setVolume('music', 12);
    expect(store.getState().volume.music).toBe(12);
    expect(store.getState().persisted).toBe(false);
  });

  it('two actions on one code in a stored blob → defaults for keys', () => {
    const keys = { ...DEFAULT_KEYS, panDown: { code: 'KeyW', label: 'W' } };
    const s = loadSettings(memory(JSON.stringify({ volume: { master: 40 }, keys })));
    expect(s.keys).toEqual(DEFAULT_KEYS);
    expect(s.volume.master).toBe(40);
  });

  it('a reserved code in a stored blob → defaults for keys', () => {
    const s = loadSettings(memory(JSON.stringify({ keys: { ...DEFAULT_KEYS, panLeft: { code: 'Escape', label: 'ESC' } } })));
    expect(s.keys).toEqual(DEFAULT_KEYS);
  });

  it('every store change persists, and the stored blob loads back', () => {
    const storage = memory();
    const store = createSettingsStore(storage);
    store.getState().setVolume('sfx', 41.4);
    store.getState().setMuted(true);
    const r = store.getState().rebind('panUp', { code: 'KeyD', label: 'D' });
    expect(r.ok && r.swappedWith).toBe('panRight');
    expect(store.getState().persisted).toBe(true);
    const back = loadSettings(storage);
    expect(back.volume.sfx).toBe(41);
    expect(back.muted).toBe(true);
    expect(back.keys.panUp.code).toBe('KeyD');
    expect(back.keys.panRight.code).toBe('KeyW');
    store.getState().resetDefaults();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('setting a volume to its current value writes and notifies nothing', () => {
    const storage = memory();
    let writes = 0;
    const store = createSettingsStore({ getItem: storage.getItem, setItem: (k, v) => (writes++, storage.setItem(k, v)) });
    let notified = 0;
    store.subscribe(() => notified++);
    store.getState().setVolume('music', 60.2);
    store.getState().setVolume('music', 60);
    expect(writes).toBe(0);
    expect(notified).toBe(0);
    store.getState().setVolume('music', 61);
    expect(writes).toBe(1);
    expect(notified).toBe(1);
  });

  it('a refused rebind changes nothing', () => {
    const store = createSettingsStore(memory());
    expect(store.getState().rebind('panUp', { code: 'Tab', label: 'TAB' })).toEqual({ ok: false, reason: 'reserved' });
    expect(store.getState().keys).toEqual(DEFAULT_KEYS);
  });

  it('an M6 v1 blob without controls (and without the command keys) loads with the defaults', () => {
    const m6 = { volume: { master: 40, music: 60, sfx: 80, notifications: 80 }, muted: false, keys: { ...DEFAULT_PAN_KEYS_ONLY, panUp: { code: 'KeyI', label: 'I' } } };
    const s = loadSettings(memory(JSON.stringify(m6)));
    expect(s.controls).toEqual({ commandGesture: 'ctrl', scrollMode: 'auto' });
    expect(s.keys.panUp.code).toBe('KeyI');
    expect(s.keys.deleteBuilding).toEqual(DEFAULT_KEYS.deleteBuilding);
    expect(s.keys.scorePanel).toEqual(DEFAULT_KEYS.scorePanel);
    expect(s.volume.master).toBe(40);
  });

  it('an M6 blob whose pan key sits on a new default command key keeps it; the command key takes the freed key', () => {
    const s = loadSettings(memory(JSON.stringify({ keys: { ...DEFAULT_PAN_KEYS_ONLY, panUp: { code: 'KeyH', label: 'H' } } })));
    expect(s.keys.panUp).toEqual({ code: 'KeyH', label: 'H' });
    expect(s.keys.home).toEqual(DEFAULT_KEYS.panUp);
    expect(validBindings(s.keys)).toBe(true);
  });

  it('a full stored key map loads back exactly', () => {
    const r = rebind(DEFAULT_KEYS, 'techTree', { code: 'KeyH', label: 'H' });
    const r2 = r.ok ? rebind(r.keys, 'panUp', { code: 'KeyT', label: 'T' }) : r;
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(loadSettings(memory(JSON.stringify({ keys: r2.keys }))).keys).toEqual(r2.keys);
  });

  it('a broken controls field falls back per field', () => {
    const s = loadSettings(memory(JSON.stringify({ controls: { commandGesture: 'meta', scrollMode: 'sideways' } })));
    expect(s.controls).toEqual({ commandGesture: 'meta', scrollMode: 'auto' });
    expect(loadSettings(memory(JSON.stringify({ controls: 7 }))).controls).toEqual(DEFAULT_SETTINGS.controls);
  });

  it('setControls persists, merges the patch, and a reset restores both tabs', () => {
    const storage = memory();
    const store = createSettingsStore(storage);
    store.getState().setControls({ commandGesture: 'alt' });
    store.getState().setControls({ scrollMode: 'pan' });
    expect(store.getState().controls).toEqual({ commandGesture: 'alt', scrollMode: 'pan' });
    expect(loadSettings(storage).controls).toEqual({ commandGesture: 'alt', scrollMode: 'pan' });
    store.getState().rebind('home', { code: 'KeyJ', label: 'J' });
    store.getState().resetDefaults();
    expect(store.getState().controls).toEqual(DEFAULT_SETTINGS.controls);
    expect(store.getState().keys).toEqual(DEFAULT_KEYS);
  });
});


describe('settings: team palette', () => {
  it('an old blob without teamPalette loads the default; a junk value too', () => {
    expect(loadSettings(memory(JSON.stringify({ muted: true }))).teamPalette).toBe('default');
    expect(loadSettings(memory(JSON.stringify({ teamPalette: 'neon' }))).teamPalette).toBe('default');
  });

  it('colorblind round-trips through storage and a reset restores the default', () => {
    const m = memory();
    const store = createSettingsStore(m);
    store.getState().setTeamPalette('colorblind');
    expect(loadSettings(m).teamPalette).toBe('colorblind');
    store.getState().resetDefaults();
    expect(store.getState().teamPalette).toBe('default');
  });
});

describe('settings: weather effects (M37)', () => {
  it('an old blob without weatherFx loads true; a junk value too', () => {
    expect(loadSettings(memory(JSON.stringify({ muted: true }))).weatherFx).toBe(true);
    expect(loadSettings(memory(JSON.stringify({ weatherFx: 'yes' }))).weatherFx).toBe(true);
  });

  it('false round-trips through storage and a reset restores true', () => {
    const m = memory();
    const store = createSettingsStore(m);
    store.getState().setWeatherFx(false);
    expect(store.getState().weatherFx).toBe(false);
    expect(loadSettings(m).weatherFx).toBe(false);
    store.getState().resetDefaults();
    expect(store.getState().weatherFx).toBe(true);
  });
});

describe('settings: wildlife (M38)', () => {
  it('an old blob without wildlife loads true and keeps its other fields; junk reads true', () => {
    const loaded = loadSettings(memory(JSON.stringify({ muted: true })));
    expect(loaded.wildlife).toBe(true);
    expect(loaded.muted).toBe(true);
    expect(loadSettings(memory(JSON.stringify({ wildlife: 'yes' }))).wildlife).toBe(true);
  });

  it('false round-trips through storage and a reset restores true', () => {
    const m = memory();
    const store = createSettingsStore(m);
    store.getState().setWildlife(false);
    expect(store.getState().wildlife).toBe(false);
    expect(loadSettings(m).wildlife).toBe(false);
    store.getState().resetDefaults();
    expect(store.getState().wildlife).toBe(true);
  });

  it('a same-value set does not write', () => {
    const m = memory();
    const store = createSettingsStore(m);
    const spy = vi.spyOn(m, 'setItem');
    store.getState().setWildlife(true);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('settings: stored key maps (fix round 1)', () => {
  const roundTrip = (steps: [Parameters<typeof rebind>[1], string][]) => {
    const storage = memory();
    const store = createSettingsStore(storage);
    for (const [action, code] of steps) {
      const r = store.getState().rebind(action, { code, label: code });
      expect(r.ok, `${action} → ${code}`).toBe(true);
    }
    expect(loadSettings(storage).keys).toEqual(store.getState().keys);
  };

  it('villagerPanel → Y, then scorePanel → V survives a reload', () => {
    roundTrip([
      ['villagerPanel', 'KeyY'],
      ['scorePanel', 'KeyV'],
    ]);
  });

  it('scorePanel on T after techTree moved, and on Delete after deleteBuilding moved, survive a reload', () => {
    roundTrip([
      ['techTree', 'KeyJ'],
      ['scorePanel', 'KeyT'],
    ]);
    roundTrip([
      ['deleteBuilding', 'KeyK'],
      ['scorePanel', 'Delete'],
    ]);
  });

  it('an M24 blob without idleVillager keeps its keys and gives the new key its default (M25)', () => {
    const { idleVillager: _dropped, ...m24Keys } = { ...DEFAULT_KEYS, home: { code: 'KeyJ', label: 'J' } };
    void _dropped;
    const s = loadSettings(memory(JSON.stringify({ keys: m24Keys })));
    expect(s.keys.home).toEqual({ code: 'KeyJ', label: 'J' });
    expect(s.keys.idleVillager).toEqual({ code: 'Period', label: '.' });
    expect(validBindings(s.keys)).toBe(true);
    // An old blob that put a command on Period: that stays, idleVillager takes a freed default.
    const onPeriod = { ...m24Keys, home: { code: 'Period', label: '.' } };
    const t = loadSettings(memory(JSON.stringify({ keys: onPeriod })));
    expect(t.keys.home.code).toBe('Period');
    expect(t.keys.idleVillager).toEqual(DEFAULT_KEYS.home);
    expect(validBindings(t.keys)).toBe(true);
  });

  it('an M25 blob without attackMove and stop keeps its keys and gives the new keys their defaults (M26)', () => {
    const { attackMove: _a, stop: _s, ...m25Keys } = { ...DEFAULT_KEYS, home: { code: 'KeyJ', label: 'J' } };
    void _a;
    void _s;
    const s = loadSettings(memory(JSON.stringify({ keys: m25Keys })));
    expect(s.keys.home).toEqual({ code: 'KeyJ', label: 'J' });
    expect(s.keys.attackMove).toEqual({ code: 'KeyQ', label: 'Q' });
    expect(s.keys.stop).toEqual({ code: 'KeyX', label: 'X' });
    expect(validBindings(s.keys)).toBe(true);
    // An old blob with a command on Q: that stays, attackMove takes a freed default.
    const onQ = { ...m25Keys, home: { code: 'KeyQ', label: 'Q' } };
    const t = loadSettings(memory(JSON.stringify({ keys: onQ })));
    expect(t.keys.home.code).toBe('KeyQ');
    expect(t.keys.attackMove).toEqual(DEFAULT_KEYS.home);
    expect(validBindings(t.keys)).toBe(true);
  });

  it('an M26 blob without patrol keeps its keys and gives patrol its default (M27)', () => {
    const { patrol: _p, ...m26Keys } = DEFAULT_KEYS;
    void _p;
    const s = loadSettings(memory(JSON.stringify({ keys: m26Keys })));
    expect(s.keys.patrol).toEqual({ code: 'KeyP', label: 'P' });
    expect(validBindings(s.keys)).toBe(true);
    const onP = { ...m26Keys, home: { code: 'KeyP', label: 'P' } };
    const t = loadSettings(memory(JSON.stringify({ keys: onP })));
    expect(t.keys.home.code).toBe('KeyP');
    expect(t.keys.patrol).toEqual(DEFAULT_KEYS.home);
    expect(validBindings(t.keys)).toBe(true);
  });

  it('an M28 blob without alertJump keeps its keys and gives alertJump its default (M29)', () => {
    const { alertJump: _j, ...m28Keys } = DEFAULT_KEYS;
    void _j;
    const s = loadSettings(memory(JSON.stringify({ keys: m28Keys })));
    expect(s.keys.alertJump).toEqual({ code: 'KeyZ', label: 'Z' });
    expect(validBindings(s.keys)).toBe(true);
    const onZ = { ...m28Keys, home: { code: 'KeyZ', label: 'Z' } };
    const t = loadSettings(memory(JSON.stringify({ keys: onZ })));
    expect(t.keys.home.code).toBe('KeyZ');
    expect(t.keys.alertJump).toEqual(DEFAULT_KEYS.home);
    expect(validBindings(t.keys)).toBe(true);
  });

  it('an M30 blob without speed keeps its keys and gives speed its default (M31)', () => {
    const { speed: _s, ...m30Keys } = DEFAULT_KEYS;
    void _s;
    const s = loadSettings(memory(JSON.stringify({ keys: m30Keys })));
    expect(s.keys.speed).toEqual({ code: 'Comma', label: ',' });
    expect(validBindings(s.keys)).toBe(true);
    const onComma = { ...m30Keys, home: { code: 'Comma', label: ',' } };
    const t = loadSettings(memory(JSON.stringify({ keys: onComma })));
    expect(t.keys.home.code).toBe('Comma');
    expect(t.keys.speed).toEqual(DEFAULT_KEYS.home);
    expect(validBindings(t.keys)).toBe(true);
  });

  it('a partial blob whose given codes take several defaults still fills every action', () => {
    const s = loadSettings(memory(JSON.stringify({ keys: { panUp: { code: 'KeyH', label: 'H' }, panDown: { code: 'KeyT', label: 'T' } } })));
    expect(validBindings(s.keys)).toBe(true);
    expect(s.keys.panUp.code).toBe('KeyH');
    expect(s.keys.panDown.code).toBe('KeyT');
    expect(s.keys.scorePanel.code).toBe('Tab');
  });
});

const DEFAULT_PAN_KEYS_ONLY = {
  panUp: DEFAULT_KEYS.panUp,
  panDown: DEFAULT_KEYS.panDown,
  panLeft: DEFAULT_KEYS.panLeft,
  panRight: DEFAULT_KEYS.panRight,
};

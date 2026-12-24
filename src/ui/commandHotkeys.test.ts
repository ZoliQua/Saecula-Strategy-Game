import { describe, expect, it } from 'vitest';
import { COMMAND_HOTKEYS } from '../config/constants';
import { commandHotkeys, hotkeyLabel } from './commandHotkeys';
import { DEFAULT_KEYS } from './keymap';
import { BUILDABLE_BY_VILLAGER } from './panels/CommandPanel';

const defaultBound = new Set(Object.values(DEFAULT_KEYS).map((k) => k.code));

describe('command panel hotkeys (M30)', () => {
  it('give the buttons the row in order, none past it', () => {
    expect(commandHotkeys(3, new Set())).toEqual(['KeyE', 'KeyR', 'KeyF']);
    const all = commandHotkeys(BUILDABLE_BY_VILLAGER.length, defaultBound);
    expect(all.slice(0, COMMAND_HOTKEYS.length)).toEqual([...COMMAND_HOTKEYS]);
    expect(all.slice(COMMAND_HOTKEYS.length)).toEqual([null, null]);
    expect(BUILDABLE_BY_VILLAGER.slice(COMMAND_HOTKEYS.length)).toEqual(['foundry', 'wonder']);
  });

  it('a key bound to a command leaves its place without one, the rest do not shift', () => {
    const bound = new Set([...defaultBound, 'KeyR']);
    expect(commandHotkeys(4, bound)).toEqual(['KeyE', null, 'KeyF', 'KeyG']);
  });

  it('the row holds no default binding, no Y or Z, and no duplicates', () => {
    for (const code of COMMAND_HOTKEYS) expect(defaultBound.has(code)).toBe(false);
    expect(COMMAND_HOTKEYS).not.toContain('KeyY');
    expect(COMMAND_HOTKEYS).not.toContain('KeyZ');
    expect(new Set(COMMAND_HOTKEYS).size).toBe(COMMAND_HOTKEYS.length);
  });

  it('labels a key with its letter', () => {
    expect(hotkeyLabel('KeyE')).toBe('E');
    expect(hotkeyLabel('Digit0')).toBe('Digit0');
  });
});

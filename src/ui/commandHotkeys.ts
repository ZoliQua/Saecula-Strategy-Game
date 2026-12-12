import { COMMAND_HOTKEYS } from '../config/constants';

/**
 * The command panel's hotkeys (M30) for `count` buttons in grid order: the
 * button at place i gets COMMAND_HOTKEYS[i], or null past the row or when
 * that code is bound to a command (the place keeps no key; the rest do not
 * shift).
 */
export function commandHotkeys(count: number, bound: ReadonlySet<string>): (string | null)[] {
  return Array.from({ length: count }, (_, i) => {
    const code = COMMAND_HOTKEYS[i];
    return code !== undefined && !bound.has(code) ? code : null;
  });
}

/** A hotkey's keycap text: the letter (the row's letters match on QWERTY and QWERTZ). */
export function hotkeyLabel(code: string): string {
  return code.startsWith('Key') ? code.slice(3) : code;
}

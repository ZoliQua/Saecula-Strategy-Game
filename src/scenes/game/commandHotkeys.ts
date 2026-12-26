import { COMMAND_HOTKEYS } from '../../config/constants';
import { settingsStore } from '../../ui/settings';
import { onKeyCodes, type KeyActionHost, type KeyActionOptions } from './KeyActions';

const ROW: ReadonlySet<string> = new Set(COMMAND_HOTKEYS);

/**
 * The command panel's hotkeys (M30): a press of a COMMAND_HOTKEYS key goes
 * to `press` (the panel decides whether a shown button holds it), with the
 * command keys' guard (typing, Ctrl / Cmd / Alt, modal card, paused scene).
 * A held key's repeats are dropped, so holding one does not fill a queue,
 * and so is a press while a mouse button is held (`pointerDown`: a box
 * drag or a wall line in progress, which a click could never interrupt).
 * A key the player bound to a command is the command's: it is not taken
 * here (no preventDefault, which would make the command's own listener
 * skip it), and the panel holds no button for it. Shift rides along (M32:
 * a train button queues a batch).
 */
export function wireCommandHotkeys(
  scene: KeyActionHost,
  press: (code: string, shift: boolean) => boolean,
  options: KeyActionOptions & { readonly pointerDown?: () => boolean } = {},
): () => void {
  const pointerDown = options.pointerDown ?? (() => false);
  const store = options.store ?? settingsStore;
  const bound = (code: string): boolean => Object.values(store.getState().keys).some((k) => k.code === code);
  return onKeyCodes(
    scene,
    (code) => ROW.has(code) && !bound(code),
    // A key that did nothing is not taken (no preventDefault).
    (e) => !e.repeat && !pointerDown() && press(e.code, e.shiftKey === true),
    options,
  );
}

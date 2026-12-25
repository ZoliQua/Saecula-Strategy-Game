import { dispatchCommand } from '../../ui/events';
import { onKeyAction, type KeyActionHost, type KeyActionOptions } from './KeyActions';

/**
 * The `speed` key (M31): each press asks for the next match speed, the same
 * `cycle-speed` command the HUD chip sends (GameScene applies it). Repeats
 * are ignored. Unwired on scene shutdown or by the returned function.
 */
export function wireSpeedKey(
  scene: KeyActionHost,
  dispatch: (cmd: { type: 'cycle-speed' }) => void = dispatchCommand,
  options: KeyActionOptions = {},
): () => void {
  return onKeyAction(
    scene,
    'speed',
    (e) => {
      if (!e.repeat) dispatch({ type: 'cycle-speed' });
    },
    options,
  );
}

import type { StoreApi } from 'zustand/vanilla';
import { AlertCursor } from '../../game/attackAlerts';
import { hu } from '../../i18n/hu';
import { showHudNotice } from '../../ui/HUD';
import { uiStore, type UiStore } from '../../ui/store';
import type { CameraController } from '../systems/CameraController';
import { onKeyAction, type KeyActionHost, type KeyActionOptions } from './KeyActions';

export interface AlertJumpDeps {
  readonly camera: Pick<CameraController, 'centerOnTile'>;
  /** Where the alerts are kept (default the UI store). */
  readonly ui?: StoreApi<UiStore>;
  /** The clock the alerts were stamped with (default performance.now). */
  readonly now?: () => number;
  /** A notice on the HUD (default showHudNotice). */
  readonly notice?: (message: string) => void;
}

/**
 * The `alertJump` key (M29): each press centres the camera on the newest
 * recent attack alert, then each older one, wrapping (AlertCursor); with
 * none recent, a notice. The selection stays. Repeats are ignored.
 * Unwired on scene shutdown or by the returned function.
 */
export function wireAlertJump(scene: KeyActionHost, d: AlertJumpDeps, options: KeyActionOptions = {}): () => void {
  const ui = d.ui ?? uiStore;
  const now = d.now ?? (() => performance.now());
  const notice = d.notice ?? ((m: string) => showHudNotice(m));
  const cursor = new AlertCursor();
  return onKeyAction(
    scene,
    'alertJump',
    (e) => {
      if (e.repeat) return;
      const alert = cursor.next(ui.getState().alerts, now());
      if (!alert) {
        notice(hu.hud.noRecentAlert);
        return;
      }
      d.camera.centerOnTile({ tx: Math.round(alert.at.tx), ty: Math.round(alert.at.ty) });
    },
    options,
  );
}

import { BELL } from '../../config/balance';
import { HUMAN_PLAYER_ID } from '../../config/constants';
import { hu } from '../../i18n/hu';
import { el } from '../dom';
import { dispatchCommand } from '../events';
import type { SelectedEntityInfo } from '../store';

/**
 * The selection panel's town bell button for the human's own finished town
 * centre (M36): "Harang" rings it; while anyone shelters in it or is on the
 * way, "Vége a riadónak" lets them out. One persistent element updated in
 * place, like the unload button.
 */
export class BellButton {
  readonly row: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly label: HTMLSpanElement;
  private targetId: number | null = null;
  private alarm = false;
  private shownKey = '';

  constructor() {
    this.label = el('span', {}, hu.hud.bell);
    this.button = el('button', { class: 'sel-delete sel-unload sel-bell', type: 'button', title: hu.hud.bellTip }, this.label);
    this.row = el('div', { class: 'sel-actions' }, this.button);
    this.row.hidden = true;
    this.button.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.targetId !== null) dispatchCommand({ type: this.alarm ? 'all-clear' : 'ring-bell', buildingId: this.targetId });
    });
  }

  render(sel: SelectedEntityInfo | null): void {
    const shelter = sel?.kind === 'building' && sel.ownerId === HUMAN_PLAYER_ID ? sel.shelter : undefined;
    this.targetId = shelter && sel ? sel.id : null;
    this.alarm = !!shelter && shelter.inside + shelter.heading > 0;
    const key = shelter && sel ? `${sel.id}:${this.alarm}` : 'none';
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.row.hidden = !shelter;
    this.label.textContent = this.alarm ? hu.hud.allClear : hu.hud.bell;
    this.button.title = this.alarm ? hu.hud.allClearTip : hu.hud.bellTip;
  }
}

/** The sheltered line of a town centre's stats: inside / capacity. */
export function shelterLine(inside: number): string {
  return `${inside} / ${BELL.capacity}`;
}

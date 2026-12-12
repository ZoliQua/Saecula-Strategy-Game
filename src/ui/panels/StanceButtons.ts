import { STANCES, type Stance } from '../../game/engage';
import { hu } from '../../i18n/hu';
import { el } from '../dom';
import { dispatchCommand } from '../events';

/**
 * The selection panel's stance row (M27): three buttons while the selection
 * holds an own fighter, the active one being its first fighter's stance. A
 * press sets the stance of every selected own fighter. One persistent element
 * updated in place, like the delete button.
 */
export class StanceButtons {
  readonly row: HTMLElement;
  private readonly buttons = new Map<Stance, HTMLButtonElement>();
  private shown: Stance | null | undefined = undefined;

  constructor() {
    this.row = el('div', { class: 'sel-stances', role: 'group', 'aria-label': hu.hud.stance });
    this.row.append(el('span', { class: 'sel-stance-label' }, hu.hud.stance));
    for (const stance of STANCES) {
      const button = el('button', { class: 'sel-stance', type: 'button', title: hu.hud.stanceTips[stance], 'aria-pressed': 'false' }, hu.hud.stances[stance]);
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        dispatchCommand({ type: 'set-stance', stance });
      });
      this.buttons.set(stance, button);
      this.row.append(button);
    }
    this.row.hidden = true;
  }

  render(stance: Stance | null): void {
    if (stance === this.shown) return;
    this.shown = stance;
    this.row.hidden = stance === null;
    for (const [s, button] of this.buttons) {
      button.classList.toggle('active', s === stance);
      button.setAttribute('aria-pressed', s === stance ? 'true' : 'false');
    }
  }
}

import { audio } from '../../audio/AudioManager';
import { hu } from '../../i18n/hu';
import { el, uiRoot } from '../dom';
import { bindModalKeys, GLYPHS } from './modalKeys';
import type { GuideGroup, GuideRow } from './keyGuideModel';
import '../hud.css';
import '../screens.css';
import '../pause.css';
import '../keyguide.css';

/** Pixels an arrow / page key scrolls the card body. */
const LINE_STEP = 48;

/**
 * The controls overview pause card (M33): the groups of `keyGuide` side by
 * side, each line its keycaps and what they do. Esc or back returns; the
 * arrow and page keys scroll the body when it does not fit.
 */
export class KeyGuide {
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly unbindKeys: () => void;
  private readonly onScrollKey = (e: KeyboardEvent): void => this.scrollKey(e);

  constructor(groups: readonly GuideGroup[], onBack: () => void) {
    audio().playSFX('ui_panel_open');
    const back = el(
      'button',
      { class: 'btn btn-ghost btn-back slots-back', type: 'button' },
      el('span', { class: 'arrow', html: GLYPHS.back }),
      el('span', {}, hu.common.back),
    );
    back.addEventListener('click', () => onBack());
    this.body = el('div', { class: 'kg-body' }, el('div', { class: 'kg-grid' }, ...groups.map((g, i) => this.group(g, i))));
    const card = el(
      'div',
      { class: 'glass kg-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': hu.keyGuide.title },
      el(
        'div',
        { class: 'pause-head kg-head' },
        el('div', { class: 'eyebrow pause-kicker' }, hu.keyGuide.kicker),
        el('h2', { class: 'pause-title' }, hu.keyGuide.title),
        el('div', { class: 'pause-ornament', 'aria-hidden': 'true' }, el('span', {}), el('i', {}), el('span', {})),
      ),
      this.body,
      el('div', { class: 'slots-foot' }, back, el('span', { class: 'pause-foot' }, el('kbd', {}, 'Esc'), el('span', {}, hu.common.back))),
    );
    this.root = el('div', { class: 'screen pause-layer kg-layer' }, card);
    uiRoot().append(this.root);
    this.unbindKeys = bindModalKeys(card, onBack);
    window.addEventListener('keydown', this.onScrollKey);
    back.focus({ preventScroll: true });
  }

  destroy(): void {
    this.unbindKeys();
    window.removeEventListener('keydown', this.onScrollKey);
    this.root.remove();
  }

  private scrollKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const page = this.body.clientHeight - LINE_STEP;
    const dy = { ArrowDown: LINE_STEP, ArrowUp: -LINE_STEP, PageDown: page, PageUp: -page }[e.key];
    if (dy === undefined) return;
    e.preventDefault();
    this.body.scrollBy({ top: dy, behavior: 'smooth' });
  }

  private group(g: GuideGroup, i: number): HTMLElement {
    return el(
      'section',
      { class: `kg-group kg-${g.id}`, style: `--i:${i}`, 'aria-label': g.title },
      el('h3', { class: 'kg-title' }, g.title),
      el('dl', { class: 'kg-rows' }, ...g.rows.flatMap((r) => this.row(r))),
    );
  }

  /** A line: its keycaps (a slash between alternatives) and what it does. */
  private row(r: GuideRow): HTMLElement[] {
    const caps = r.keys.flatMap((k, j) => (j === 0 ? [el('kbd', {}, k)] : [el('span', { class: 'kg-or', 'aria-hidden': 'true' }, '/'), el('kbd', {}, k)]));
    return [el('dt', { class: 'kg-keys' }, ...caps), el('dd', { class: 'kg-what' }, r.label)];
  }
}

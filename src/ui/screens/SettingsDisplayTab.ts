import { hu } from '../../i18n/hu';
import { el } from '../dom';
import { settingsStore, TEAM_PALETTES, type SettingsStore, type TeamPalette } from '../settings';
import { Segmented } from './Segmented';
import '../setup.css';

const PALETTE_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.8 0-1.3-1.1-1.5-1.1-2.7 0-.9.7-1.5 1.6-1.5H17a3.5 3.5 0 0 0 3.5-3.5C20.5 6.7 16.7 3.5 12 3.5Z"/><path d="M7.5 11h.01M10 7.8h.01M14.2 7.8h.01"/></svg>`;

const WEATHER_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15.5h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.3 9.6 3 3 0 0 0 7 15.5Z"/><path d="m9 18-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/></svg>`;

const WILDLIFE_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10c3-5 6-5 9 0 3-5 6-5 9 0"/><path d="M12 10v3.5M9 20l3-6.5 3 6.5"/></svg>`;

type OnOff = 'on' | 'off';

/**
 * The settings card's "Megjelenítés" tab: the team-colour palette (applies
 * from the next match) the weather effects (M37) and the wildlife (M38), both at once.
 */
export class SettingsDisplayTab {
  readonly root: HTMLElement;
  private readonly palette: Segmented<TeamPalette>;
  private readonly weather: Segmented<OnOff>;
  private readonly wildlife: Segmented<OnOff>;

  constructor(after: (change: () => void) => void) {
    const t = hu.settings;
    this.palette = new Segmented(
      'palette',
      t.teamPalette,
      TEAM_PALETTES.map((p) => ({ value: p, label: t.teamPalettes[p] })),
      settingsStore.getState().teamPalette,
      (v) => after(() => settingsStore.getState().setTeamPalette(v)),
    );
    this.weather = new Segmented<OnOff>(
      'weather-fx',
      t.weatherEffects,
      [
        { value: 'on', label: t.weatherEffectsOn },
        { value: 'off', label: t.weatherEffectsOff },
      ],
      settingsStore.getState().weatherFx ? 'on' : 'off',
      (v) => after(() => settingsStore.getState().setWeatherFx(v === 'on')),
    );
    this.wildlife = new Segmented<OnOff>(
      'wildlife',
      t.wildlife,
      [
        { value: 'on', label: t.wildlifeOn },
        { value: 'off', label: t.wildlifeOff },
      ],
      settingsStore.getState().wildlife ? 'on' : 'off',
      (v) => after(() => settingsStore.getState().setWildlife(v === 'on')),
    );
    this.root = el(
      'div',
      { class: 'set-tab-content' },
      el(
        'section',
        { class: 'set-section', style: '--i:0' },
        el('header', { class: 'set-section-head' }, el('span', { class: 'set-section-icon', html: PALETTE_ICON }), el('h3', {}, t.teamColors)),
        el(
          'div',
          { class: 'set-panel set-controls' },
          el('div', { class: 'set-control' }, el('span', { class: 'set-label' }, t.teamPalette), this.palette.root),
          el('p', { class: 'set-hint' }, t.teamPaletteNote),
        ),
      ),
      el(
        'section',
        { class: 'set-section', style: '--i:1' },
        el('header', { class: 'set-section-head' }, el('span', { class: 'set-section-icon', html: WEATHER_ICON }), el('h3', {}, t.weatherEffects)),
        el(
          'div',
          { class: 'set-panel set-controls' },
          el('div', { class: 'set-control' }, el('span', { class: 'set-label' }, t.weatherEffectsLabel), this.weather.root),
          el('p', { class: 'set-hint' }, t.weatherEffectsTip),
        ),
      ),
      el(
        'section',
        { class: 'set-section', style: '--i:2' },
        el('header', { class: 'set-section-head' }, el('span', { class: 'set-section-icon', html: WILDLIFE_ICON }), el('h3', {}, t.wildlife)),
        el(
          'div',
          { class: 'set-panel set-controls' },
          el('div', { class: 'set-control' }, el('span', { class: 'set-label' }, t.wildlifeLabel), this.wildlife.root),
          el('p', { class: 'set-hint' }, t.wildlifeTip),
        ),
      ),
    );
  }

  sync(s: SettingsStore): void {
    this.palette.set(s.teamPalette);
    this.weather.set(s.weatherFx ? 'on' : 'off');
    this.wildlife.set(s.wildlife ? 'on' : 'off');
  }

  focusFirst(): void {
    this.root.querySelector<HTMLButtonElement>('button[aria-checked="true"]')?.focus({ preventScroll: true });
  }
}

import type { SeasonState } from '../../game/seasons';
import type { WeatherState } from '../../game/weather';
import { hu } from '../../i18n/hu';
import { el } from '../dom';
import type { SeasonChipInfo, UiStore } from '../store';

const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const CLOUD = '<path d="M7 15h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.3 9.1 3 3 0 0 0 7 15Z"/>';

/** A small glyph per weather (sun, rain, storm, snow, fog). */
const WEATHER_ICON: Readonly<Record<SeasonChipInfo['weather'], string>> = {
  clear: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
  rain: svg(`${CLOUD}<path d="m9 18-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/>`),
  storm: svg(`${CLOUD}<path d="m13 15-2.5 4h3L11 22.5"/>`),
  snow: svg('<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6l2.5-1.5M9.5 19.5 12 18l2.5 1.5"/>'),
  fog: svg('<path d="M4 9h13M7 13h13M4 17h11"/>'),
};

/**
 * The chip's model for the season and weather now: the weather shown is
 * the one more than half faded in (no flicker at a spell start).
 */
export function seasonChipOf(s: SeasonState, w: WeatherState): SeasonChipInfo {
  return { season: s.current, weather: w.fade >= 0.5 ? w.current : w.previous, remainingMs: s.remainingMs };
}

/** Two chips show the same text (the store is only written on a change). */
export function sameChip(a: SeasonChipInfo | null, b: SeasonChipInfo | null): boolean {
  if (a === null || b === null) return a === b;
  const mins = (c: SeasonChipInfo): number => (Number.isFinite(c.remainingMs) ? Math.ceil(c.remainingMs / 60_000) : -1);
  return a.season === b.season && a.weather === b.weather && mins(a) === mins(b);
}

/** The chip's text („Ősz · eső”) and its tooltip (whole game minutes left, rounded up; a fixed season says so). */
export function seasonChipText(chip: SeasonChipInfo): { label: string; tip: string } {
  const t = hu.hud;
  const label = t.seasonChip(t.seasonNames[chip.season], t.weatherNames[chip.weather]);
  const tip = Number.isFinite(chip.remainingMs) ? t.seasonLeft(Math.max(1, Math.ceil(chip.remainingMs / 60_000))) : t.seasonFixed;
  return { label, tip };
}

/** The season and weather chip in the HUD clock (M37); hidden outside a match. */
export class SeasonChip {
  readonly root: HTMLElement;
  private readonly icon: HTMLElement;
  private readonly text: HTMLElement;
  private shown: SeasonChipInfo | null = null;

  constructor() {
    this.icon = el('span', { class: 'season-chip-icon' });
    this.text = el('span', {});
    this.root = el('span', { class: 'season-chip' }, this.icon, this.text);
  }

  render(state: UiStore): void {
    const chip = state.seasonChip;
    if (chip === this.shown) return;
    this.shown = chip;
    this.root.classList.toggle('show', chip !== null);
    if (!chip) return;
    const { label, tip } = seasonChipText(chip);
    this.text.textContent = label;
    this.root.title = tip;
    this.root.dataset['season'] = chip.season;
    this.icon.innerHTML = WEATHER_ICON[chip.weather];
  }
}

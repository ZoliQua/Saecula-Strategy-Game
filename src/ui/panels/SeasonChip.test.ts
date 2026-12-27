import { describe, expect, it } from 'vitest';
import { seasonAt } from '../../game/seasons';
import { sameChip, seasonChipOf, seasonChipText } from './SeasonChip';

describe('season chip', () => {
  it('names the season and the weather', () => {
    expect(seasonChipText({ season: 'autumn', weather: 'rain', remainingMs: 60_000 }).label).toBe('Ősz · eső');
    expect(seasonChipText({ season: 'winter', weather: 'snow', remainingMs: 60_000 }).label).toBe('Tél · havazás');
  });

  it('the tooltip rounds the minutes left up; a fixed season has no countdown', () => {
    expect(seasonChipText({ season: 'spring', weather: 'clear', remainingMs: 61_000 }).tip).toBe('Még 2 perc az évszakból');
    expect(seasonChipText({ season: 'spring', weather: 'clear', remainingMs: 120_000 }).tip).toBe('Még 2 perc az évszakból');
    expect(seasonChipText({ season: 'spring', weather: 'clear', remainingMs: 1 }).tip).toBe('Még 1 perc az évszakból');
    expect(seasonChipText({ season: 'summer', weather: 'fog', remainingMs: Infinity }).tip).toBe('Rögzített évszak');
  });

  it('shows the weather once it is more than half faded in', () => {
    const s = seasonAt(0, 'cycle');
    expect(seasonChipOf(s, { current: 'rain', previous: 'clear', fade: 0.3 }).weather).toBe('clear');
    expect(seasonChipOf(s, { current: 'rain', previous: 'clear', fade: 0.5 }).weather).toBe('rain');
    expect(seasonChipOf(seasonAt(0, 'winter'), { current: 'snow', previous: 'snow', fade: 1 }).remainingMs).toBe(Infinity);
  });

  it('two chips with the same text compare equal (no store write per second)', () => {
    const a = { season: 'spring', weather: 'rain', remainingMs: 500_000 } as const;
    expect(sameChip(a, { ...a, remainingMs: 490_000 })).toBe(true);
    expect(sameChip(a, { ...a, remainingMs: 420_000 })).toBe(false);
    expect(sameChip(a, { ...a, weather: 'fog' })).toBe(false);
    expect(sameChip(null, null)).toBe(true);
    expect(sameChip(a, null)).toBe(false);
  });
});

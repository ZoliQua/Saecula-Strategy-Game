import { describe, expect, it } from 'vitest';
import { GAME_SPEEDS } from '../../config/balance';
import { gameDelta, nextSpeed } from './gameClock';

describe('gameDelta', () => {
  it('speed 1 with no dev scale is the real delta, unchanged', () => {
    expect(gameDelta(16.7, 1, 1)).toBe(16.7);
  });
  it('scales by the chosen speed', () => {
    expect(gameDelta(16, 2, 1)).toBe(32);
    expect(gameDelta(20, 1.5, 1)).toBe(30);
  });
  it('the dev scale multiplies the chosen speed', () => {
    expect(gameDelta(10, 2, 4)).toBe(80);
  });
});

describe('nextSpeed (M31)', () => {
  it('steps through the setup speeds in order and wraps', () => {
    expect(GAME_SPEEDS).toEqual([1, 1.5, 2]);
    expect(nextSpeed(1)).toBe(1.5);
    expect(nextSpeed(1.5)).toBe(2);
    expect(nextSpeed(2)).toBe(1);
  });
  it('an unknown speed starts over at 1×', () => {
    expect(nextSpeed(3)).toBe(1);
    expect(nextSpeed(0.5)).toBe(1);
  });
});

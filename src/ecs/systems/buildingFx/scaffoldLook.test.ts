import { describe, expect, it } from 'vitest';
import { SCAFFOLD } from '../../../config/visual';
import { fadeOutAlpha, ghostCrop, scaffoldCrop, wantsScaffold } from './scaffoldLook';
import { siteShownHeight } from './siteLook';

describe('scaffoldCrop', () => {
  it('follows the rising building plus the lead', () => {
    const c = scaffoldCrop(400, 0, 0.5);
    expect(c.y).toBe(Math.floor((400 - siteShownHeight(400, 0) - 20) * 0.5));
    expect(c.y + c.h).toBeGreaterThanOrEqual(200);
  });
  it('covers everything when finished and never goes negative', () => {
    expect(scaffoldCrop(400, 1, 0.5).y).toBe(0);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) expect(scaffoldCrop(60, t, 0.5).y).toBeGreaterThanOrEqual(0);
  });
  it('reaches into the ghost', () => {
    for (const t of [0, 0.3, 0.6, 1]) expect(scaffoldCrop(400, t).y * 2).toBeLessThanOrEqual(ghostCrop(400, t).h);
  });
});

describe('ghostCrop', () => {
  it('shrinks to nothing at t 1', () => {
    expect(ghostCrop(400, 1).h).toBe(0);
    expect(ghostCrop(400, 0).h).toBe(400 - siteShownHeight(400, 0));
    expect(ghostCrop(400, 0).y).toBe(0);
  });
});

describe('wantsScaffold', () => {
  it('skips walls, farms, wonders and small frames', () => {
    expect(wantsScaffold('wall', 500)).toBe(false);
    expect(wantsScaffold('farm', 500)).toBe(false);
    expect(wantsScaffold('wonder', 500)).toBe(false);
    expect(wantsScaffold('barracks', 400)).toBe(true);
    expect(wantsScaffold('house', 100)).toBe(false);
  });
});

describe('fadeOutAlpha', () => {
  it('fades linearly and clamps', () => {
    expect(fadeOutAlpha(0)).toBe(1);
    expect(fadeOutAlpha(SCAFFOLD.fadeOutMs)).toBe(0);
    expect(fadeOutAlpha(-5)).toBe(1);
    expect(fadeOutAlpha(SCAFFOLD.fadeOutMs / 2)).toBeCloseTo(0.5);
    expect(fadeOutAlpha(1e9)).toBe(0);
  });
});

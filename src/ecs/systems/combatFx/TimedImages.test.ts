import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { TimedImages } from './TimedImages';

/** The parts of a Phaser Image the pool touches. */
function fakeImage() {
  const img = {
    active: true,
    visible: true,
    alpha: 1,
    mask: null,
    setActive(v: boolean) { img.active = v; return img; },
    setVisible(v: boolean) { img.visible = v; return img; },
    setAlpha(v: number) { img.alpha = v; return img; },
    clearMask() { return img; },
    destroy() {},
  };
  return img;
}
const make = () => fakeImage() as unknown as Phaser.GameObjects.Image;

describe('TimedImages', () => {
  it('holds the cap and recycles the oldest first', () => {
    const cap = 5;
    const t = new TimedImages(make, cap);
    const ticks = Array.from({ length: cap + 3 }, () => vi.fn(() => true));
    ticks.forEach((tick, i) => t.spawn(i, tick));
    expect(t.count).toBe(cap);
    for (const tick of ticks) tick.mockClear();
    t.update(100);
    ticks.slice(0, 3).forEach((tick) => expect(tick).not.toHaveBeenCalled());
    ticks.slice(3).forEach((tick) => expect(tick).toHaveBeenCalledTimes(1));
  });

  it('releases an image whose tick returns false', () => {
    const t = new TimedImages(make, 4);
    const img = t.spawn(0, (_img, age) => age < 50);
    t.update(10);
    expect(t.count).toBe(1);
    t.update(60);
    expect(t.count).toBe(0);
    expect(img.visible).toBe(false);
  });

  it('keeps every age when updated twice with the same now (a paused game)', () => {
    const t = new TimedImages(make, 4);
    const ages: number[] = [];
    t.spawn(100, (_img, age) => (ages.push(age), true));
    t.update(400);
    t.update(400);
    expect(ages).toEqual([0, 300, 300]);
  });
});

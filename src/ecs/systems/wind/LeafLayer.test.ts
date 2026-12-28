import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
const { leafZoomScale } = await import('./LeafLayer');

describe('leafZoomScale', () => {
  it('is 1 at and above holdSizeBelowZoom and holds the screen size below it', () => {
    expect(leafZoomScale(1)).toBe(1);
    expect(leafZoomScale(2)).toBe(1);
    expect(leafZoomScale(0.75)).toBe(1);
    expect(leafZoomScale(0.5)).toBeCloseTo(1.5, 9);
    expect(leafZoomScale(0.5) * 0.5).toBeCloseTo(0.75, 9);
  });

  it('ignores a bad zoom', () => {
    expect(leafZoomScale(0)).toBe(1);
    expect(leafZoomScale(Number.NaN)).toBe(1);
  });
});

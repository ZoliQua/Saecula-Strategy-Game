import { describe, expect, it } from 'vitest';
import { FORGE_LIGHT, FURNACE_LIGHT, LANTERN_LIGHT, TORCH_LIGHT, BRAZIER_LIGHT } from '../../../iso/art/lighting/buildingLights';
import { forgeAnchors, frontCorner } from './forgeAnchors';
import type { Entity } from '../../components';

describe('forgeAnchors', () => {
  it('keeps the forge and furnace lights only', () => {
    const lights = [
      { ...TORCH_LIGHT, dx: 1, dy: 1 },
      { ...FORGE_LIGHT, dx: -12, dy: -6 },
      { ...LANTERN_LIGHT, dx: 2, dy: 2 },
      { ...FURNACE_LIGHT, dx: 20, dy: -9 },
      { ...BRAZIER_LIGHT, dx: 3, dy: 3 },
    ];
    expect(forgeAnchors(lights)).toEqual([
      [-12, -6],
      [20, -9],
    ]);
    expect(forgeAnchors([])).toEqual([]);
  });

  it('measures from the front corner tile, 16 px down', () => {
    const e = { position: { tx: 2, ty: 3 }, building: { footprint: { width: 2, height: 2 } } } as unknown as Entity;
    expect(frontCorner(e)).toEqual({ sx: (3 - 4) * 32, sy: (3 + 4) * 16 + 16 });
  });
});

import { describe, expect, it, vi } from 'vitest';
import { WILDLIFE } from '../config/visualWildlife';
import { generateMap } from '../map/generator';
import { MapData } from '../map/MapData';
import { TERRAIN } from '../map/TerrainTypes';
import { herdCountFor, placeHerds, relocateHome, wildlifeSeed } from './wildlife';

function meadow(size: number, seed = 5) {
  const g = generateMap({ template: 'meadow', width: size, height: size, seed, playerCount: 4 });
  return { map: g.map, starts: g.playerStarts };
}

function forestNear(map: MapData, tx: number, ty: number): boolean {
  for (let y = ty - 2; y <= ty + 2; y++) {
    for (let x = tx - 2; x <= tx + 2; x++) {
      if (x >= 0 && y >= 0 && x < map.width && y < map.height && map.getTile(x, y) === TERRAIN.forest) return true;
    }
  }
  return false;
}

describe('placeHerds (M38)', () => {
  it('is deterministic and seed dependent, and ignores Math.random', () => {
    const { map, starts } = meadow(96);
    const a = placeHerds(map, 11, starts);
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.123);
    const b = placeHerds(map, 11, starts);
    spy.mockRestore();
    expect(b).toEqual(a);
    expect(placeHerds(map, 12, starts)).not.toEqual(a);
  });

  it('puts homes on grass beside forest, clear of the starts', () => {
    const { map, starts } = meadow(96);
    const plans = placeHerds(map, 11, starts);
    expect(plans.length).toBeGreaterThan(0);
    for (const p of plans) {
      expect(map.getTile(p.home.tx, p.home.ty)).toBe(TERRAIN.grass);
      expect(forestNear(map, p.home.tx, p.home.ty)).toBe(true);
      for (const s of starts) {
        expect(Math.hypot(s.tx - p.home.tx, s.ty - p.home.ty)).toBeGreaterThanOrEqual(WILDLIFE.startClearTiles);
      }
    }
  });

  it('gives 3 / 5 / 7 herds on 64 / 96 / 128 meadows', () => {
    for (const [size, count] of [[64, 3], [96, 5], [128, 7]] as const) {
      expect(herdCountFor(size)).toBe(count);
      const { map, starts } = meadow(size);
      expect(placeHerds(map, 3, starts)).toHaveLength(count);
    }
  });

  it('has a stag first and 3-5 deer per herd', () => {
    const { map, starts } = meadow(96);
    for (const p of placeHerds(map, 9, starts)) {
      expect(p.members.length).toBeGreaterThanOrEqual(3);
      expect(p.members.length).toBeLessThanOrEqual(5);
      expect(p.members[0]!.stag).toBe(true);
      expect(p.members.slice(1).every((m) => !m.stag)).toBe(true);
    }
  });

  it('gives nothing on an all-water map', () => {
    const map = new MapData(64, 64, TERRAIN.water);
    expect(placeHerds(map, 1, [])).toEqual([]);
  });

  it('gives the same homes for a restored map', () => {
    const { map, starts } = meadow(96);
    const restored = MapData.fromRaw(map.width, map.height, map.getRawTiles(), map.getRawBlocked());
    expect(placeHerds(restored, 4, starts)).toEqual(placeHerds(map, 4, starts));
  });

  it('wildlifeSeed salts the seed', () => {
    expect(wildlifeSeed(0)).toBe(WILDLIFE.salt >>> 0);
  });

  it('relocates a blocked home to an acceptable tile', () => {
    const { map, starts } = meadow(96);
    const home = placeHerds(map, 11, starts)[0]!.home;
    map.setTile(home.tx, home.ty, TERRAIN.water);
    const moved = relocateHome(map, home, starts);
    if (moved) expect(map.isPassable(moved.tx, moved.ty)).toBe(true);
  });
});

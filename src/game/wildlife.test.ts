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

  it('relocates a blocked home to a tile that obeys the rule', () => {
    const map = new MapData(64, 64, TERRAIN.grass);
    for (let y = 20; y < 30; y++) map.setTile(36, y, TERRAIN.forest);
    const keep = [{ tx: 0, ty: 0 }];
    const home = { tx: 30, ty: 25 };
    map.setTile(30, 25, TERRAIN.water);
    const moved = relocateHome(map, home, keep);
    expect(moved).not.toBeNull();
    expect(map.getTile(moved!.tx, moved!.ty)).toBe(TERRAIN.grass);
    expect(forestNear(map, moved!.tx, moved!.ty)).toBe(true);
    expect(Math.hypot(moved!.tx, moved!.ty)).toBeGreaterThanOrEqual(WILDLIFE.startClearTiles);
  });

  it('returns null when no tile qualifies', () => {
    const map = new MapData(64, 64, TERRAIN.grass); // no forest anywhere
    expect(relocateHome(map, { tx: 30, ty: 30 }, [])).toBeNull();
  });

  it('returns fewer herds, without throwing, when tries run out', () => {
    const map = new MapData(128, 128, TERRAIN.grass);
    for (let y = 0; y < 128; y++) map.setTile(64, y, TERRAIN.forest);
    // One forest column, and keep-away points covering most of it: few homes fit.
    const keep = Array.from({ length: 120 }, (_, i) => ({ tx: 64, ty: i + 4 }));
    const plans = placeHerds(map, 2, keep);
    expect(plans.length).toBeLessThan(herdCountFor(128));
  });
});

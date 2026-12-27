import { describe, expect, it } from 'vitest';
import { createHerd } from '../../../game/herd';
import { tileToScreen } from '../../../iso/coordinates';
import type { ViewRect } from '../../../iso/liveView';
import { FogOfWarData } from '../../../map/FogOfWarData';
import { MapData } from '../../../map/MapData';
import { TERRAIN } from '../../../map/TerrainTypes';
import { createEcsWorld } from '../../world';
import { boxTiles, deerVisible, lerpColor, scanWater, threatsNear, townCentres, viewTileBox } from './wildlifeView';

/** A 1280×720 view centred on tile (tx, ty). */
function viewAt(tx: number, ty: number, w = 1280, h = 720): ViewRect {
  const s = tileToScreen({ tx, ty });
  const x = s.sx - w / 2;
  const y = s.sy - h / 2;
  return { x, y, width: w, height: h, right: x + w, bottom: y + h };
}

function seenAround(fog: FogOfWarData, tx: number, ty: number, r: number): void {
  for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++) fog.markVisible(x, y);
}

describe('deerVisible (M38)', () => {
  it('shows a deer on a seen tile in view, not on an explored-only tile or out of view', () => {
    const fog = new FogOfWarData(64, 64);
    seenAround(fog, 20, 20, 3);
    const view = viewAt(20, 20);
    expect(deerVisible(fog, { tx: 20.4, ty: 20 }, view)).toBe(true);
    // Seen, then dimmed to explored: hidden that frame.
    fog.dimVisibleToExplored();
    expect(deerVisible(fog, { tx: 20, ty: 20 }, view)).toBe(false);
    seenAround(fog, 20, 20, 3);
    expect(deerVisible(fog, { tx: 20, ty: 20 }, viewAt(50, 50))).toBe(false);
    // A step onto an unseen tile hides it once the pose rounds onto that tile.
    expect(deerVisible(fog, { tx: 23.6, ty: 20 }, view)).toBe(false);
  });
});

describe('threatsNear (M38)', () => {
  it('keeps a unit 4 tiles from a herd and drops one 40 tiles away', () => {
    const herd = createHerd({ index: 0, home: { tx: 30, ty: 30 }, members: [{ stag: true, tx: 30, ty: 30 }, { stag: false, tx: 31, ty: 30 }] }, 1);
    const near = { position: { tx: 34, ty: 30 } };
    const far = { position: { tx: 70, ty: 30 } };
    const dying = { position: { tx: 32, ty: 30 }, dying: { ttlMs: 100 } };
    expect(threatsNear([near, far, dying], [herd], 9)).toEqual([[{ tx: 34, ty: 30 }]]);
  });
});

describe('scanWater (M38)', () => {
  const map = new MapData(64, 64, TERRAIN.grass);
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) map.setTile(x, y, TERRAIN.water);
  map.setTile(18, 18, TERRAIN.fish);
  map.setTile(22, 22, TERRAIN.fish);
  map.setTile(28, 12, TERRAIN.fish);

  it('lists only the seen fish tiles in view', () => {
    const fog = new FogOfWarData(64, 64);
    seenAround(fog, 18, 18, 2);
    fog.markVisible(28, 12);
    expect(scanWater(map, fog, viewAt(18, 18, 400, 300)).fish).toEqual([{ tx: 18, ty: 18 }]);
  });

  it('finds a seen sea tile deterministically, none without seen water', () => {
    const fog = new FogOfWarData(64, 64);
    seenAround(fog, 12, 12, 2);
    const view = viewAt(14, 14);
    const a = scanWater(map, fog, view).sea;
    expect(a).not.toBeNull();
    expect(scanWater(map, fog, view).sea).toEqual(a);
    expect(scanWater(map, new FogOfWarData(64, 64), view).sea).toBeNull();
  });

  it('prefers open water over a shore tile, so the gull circle stays over the sea', () => {
    const fog = new FogOfWarData(64, 64);
    seenAround(fog, 20, 20, 12);
    // View centred on the shore (ty = 10 is the top edge of the water).
    const t = scanWater(map, fog, viewAt(15, 10)).sea!;
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]] as const) expect(map.getTile(t.tx + dx, t.ty + dy)).not.toBe(TERRAIN.grass);
  });

  it('examines no more tiles than the view box holds, even at zoom 0.5 on a big map', () => {
    const big = new MapData(128, 128, TERRAIN.grass);
    let reads = 0;
    const counting = { width: 128, height: 128, isPassable: () => true, getTile: (x: number, y: number) => (reads++, big.getTile(x, y)) };
    const view = viewAt(64, 64, 2560, 1440);
    const r = scanWater(counting, new FogOfWarData(128, 128), view);
    const box = boxTiles(viewTileBox(view, 128, 128));
    expect(r.visited).toBeLessThanOrEqual(box);
    expect(reads).toBeLessThanOrEqual(box);
  });
});

describe('townCentres and lerpColor (M38)', () => {
  it('lists the middle tile of each standing town centre only', () => {
    const world = createEcsWorld();
    world.add({ position: { tx: 10, ty: 10 }, building: { type: 'town_center', footprint: { width: 3, height: 3 } } });
    world.add({ position: { tx: 40, ty: 40 }, building: { type: 'town_center', footprint: { width: 3, height: 3 } }, dying: { ttlMs: 500 } });
    world.add({ position: { tx: 20, ty: 20 }, building: { type: 'house', footprint: { width: 2, height: 2 } } });
    expect(townCentres(world)).toEqual([{ tx: 11, ty: 11 }]);
  });

  it('blends colours per channel', () => {
    expect(lerpColor(0xffffff, 0x000000, 0)).toBe(0xffffff);
    expect(lerpColor(0xffffff, 0x000000, 1)).toBe(0);
    expect(lerpColor(0xff0000, 0x0000ff, 0.5)).toBe(0x800080);
  });
});

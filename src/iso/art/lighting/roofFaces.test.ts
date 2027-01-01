import { beforeAll, describe, expect, it } from 'vitest';
import { CIV_IDS } from '../../../config/civs';
import type { BuildingType } from '../../../types';
import { PINNED_BUILDING_TYPES } from '../testing/pinnedArt.testkit';
import { installRecordingCanvas } from '../testing/recordingCanvas.testkit';
import { holdsSnow, shiftRoofs, snowRelevant, type RoofPolygon } from './roofFaces';
import { N_LEFT, N_UP } from './viewSpace';

const wall: RoofPolygon = { pts: [[0, 0], [1, 0], [1, 1]], n: N_LEFT };
const top: RoofPolygon = { pts: [[0, 0], [1, 0], [1, 1]], n: N_UP };

describe('roof faces', () => {
  it('keep the log from the first snow-holding face on', () => {
    expect(snowRelevant([wall, wall])).toEqual([]);
    expect(snowRelevant([wall, top, wall])).toEqual([top, wall]);
    expect(holdsSnow(top)).toBe(true);
    expect(holdsSnow(wall)).toBe(false);
    expect(holdsSnow({ pts: top.pts, n: null })).toBe(false);
  });

  it('move with a texture trim', () => {
    expect(shiftRoofs([top], 1, 2)[0]!.pts).toEqual([[-1, -2], [0, -2], [0, -1]]);
  });
});

describe('the painter logs its faces', () => {
  let buildings: typeof import('../buildings');
  let walls: typeof import('../walls/paintWall');
  let IsoPainter: typeof import('../isoPainter').IsoPainter;
  beforeAll(async () => {
    installRecordingCanvas();
    buildings = await import('../buildings');
    walls = await import('../walls/paintWall');
    IsoPainter = (await import('../isoPainter')).IsoPainter;
  });

  it('roof slopes hold snow, ground plates are tagged, the foot shadow is not logged', () => {
    const p = new IsoPainter(2, 2, 80, 1);
    p.footShadow();
    p.ground(0, 0, 2, 2, 0x777777);
    p.box(0.2, 0.2, 1.8, 1.8, 0, 30, { color: 0x888888 });
    p.hipRoof(0.2, 0.2, 1.8, 1.8, 30, 24, 0x993322);
    const roofs = p.result().roofs ?? [];
    expect(roofs[0]!.ground).toBe(true);
    const slopes = roofs.filter((f) => holdsSnow(f) && !f.ground);
    expect(slopes.length).toBe(4);
  });

  it('every civ and age has snow-holding roofs on its buildings and walls (farms: only fields)', () => {
    const bare: string[] = [];
    for (const civ of CIV_IDS) {
      for (const age of [1, 2, 3] as const) {
        for (const type of PINNED_BUILDING_TYPES) {
          if (type === 'farm') continue;
          const roofs = buildings.paintBuilding(type as BuildingType, 0x3b6fd6, age, civ).roofs ?? [];
          if (!roofs.some((f) => holdsSnow(f) && !f.ground)) bare.push(`${civ}/${type}@${age}`);
        }
        const wallRoofs = walls.paintWallPiece(0b1010, age, civ).roofs ?? [];
        if (!wallRoofs.some((f) => holdsSnow(f) && !f.ground)) bare.push(`${civ}/wall@${age}`);
      }
    }
    // Finnish Roman mining camp: an open shaft with no roof.
    expect(bare).toEqual(['finnish/mining_camp@1']);
  }, 60_000);

  it('team variants log the same faces (they share one overlay)', () => {
    const a = buildings.paintBuilding('town_center', 0x3b6fd6, 2, 'english').roofs;
    const b = buildings.paintBuilding('town_center', 0xd63b3b, 2, 'english', false).roofs;
    expect(b).toEqual(a);
  });
});

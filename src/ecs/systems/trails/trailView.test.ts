import { describe, expect, it } from 'vitest';
import { TRACKS, WORK_FX } from '../../../config/visualTracks';
import { screenDir } from '../../../game/tracks';
import { screenToTile, tileToScreen } from '../../../iso/coordinates';
import type { ViewRect } from '../../../iso/liveView';
import { renderScreenPos, type Renderable } from '../renderPlacement';
import { drawnTile, markShown, movingNow, wakeTint, workPoint } from './trailView';

const view: ViewRect = { x: -400, y: -200, width: 800, height: 400, right: 400, bottom: 200 };
/** Tile (2, 3) seen now; (4, 4) only explored (not visible). */
const fog = { isVisible: (tx: number, ty: number) => tx === 2 && ty === 3 };

describe('markShown', () => {
  it('shows on a visible tile in view', () => {
    const s = tileToScreen({ tx: 2, ty: 3 });
    expect(markShown(fog, 2.2, 2.9, view, s.sx, s.sy)).toBe(true);
  });
  it('hides on an explored-only tile', () => {
    const s = tileToScreen({ tx: 4, ty: 4 });
    expect(markShown(fog, 4, 4, view, s.sx, s.sy)).toBe(false);
  });
  it('hides a point beyond the view margin', () => {
    expect(markShown(fog, 2, 3, view, view.right + TRACKS.viewMarginPx + 1, 0)).toBe(false);
    expect(markShown(fog, 2, 3, view, view.right + TRACKS.viewMarginPx - 1, 0)).toBe(true);
  });
});

describe('movingNow', () => {
  it('is true for a path, false for an empty path or no movable', () => {
    expect(movingNow({ movable: { path: [{ tx: 1, ty: 1 }] } })).toBe(true);
    expect(movingNow({ movable: { path: [] } })).toBe(false);
    expect(movingNow({})).toBe(false);
  });
});

describe('drawnTile', () => {
  it('matches the drawn sprite position at progress 0, 0.5 and 1', () => {
    for (const progress of [0, 0.5, 1]) {
      const e = { position: { tx: 5, ty: 7 }, renderable: { textureKey: 'x' }, movable: { speed: 1, path: [{ tx: 6, ty: 6 }], progress, facing: 'NE' as const } };
      const want = screenToTile(renderScreenPos(e as unknown as Renderable));
      const got = drawnTile(e);
      expect(got.tx).toBeCloseTo(want.tx, 6);
      expect(got.ty).toBeCloseTo(want.ty, 6);
    }
  });
  it('is the tile itself without a path', () => {
    expect(drawnTile({ position: { tx: 3, ty: 4 } })).toEqual({ tx: 3, ty: 4 });
  });
});

describe('wakeTint', () => {
  it('runs from the summer to the cold tint with the snow', () => {
    expect(wakeTint(0)).toBe(TRACKS.wake.tint);
    expect(wakeTint(1)).toBe(TRACKS.wake.coldTint);
  });
});

describe('workPoint', () => {
  it('lies reachPx toward the node and liftPx up', () => {
    const unit = { sx: 100, sy: 50 };
    const p = workPoint(unit, { tx: 4, ty: 3 }, { tx: 3, ty: 3 }, 'wood');
    const d = screenDir(1, 0);
    expect(p.x).toBeCloseTo(unit.sx + d.x * WORK_FX.reachPx, 2);
    expect(p.y + WORK_FX.liftPx.wood).toBeCloseTo(unit.sy + d.y * WORK_FX.reachPx, 2);
    expect(Math.hypot(p.x - unit.sx, p.y + WORK_FX.liftPx.wood - unit.sy)).toBeCloseTo(WORK_FX.reachPx, 2);
  });
});

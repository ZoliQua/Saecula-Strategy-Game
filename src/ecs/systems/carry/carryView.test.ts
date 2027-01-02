import { describe, expect, it } from 'vitest';
import { LOADS, REMAINS } from '../../../config/visualCarry';
import { loadFrame } from '../../../game/loads';
import { darken } from '../../../game/remains';
import { teamMaskKey } from '../../../iso/art/artKeys';
import type { UnitType } from '../../../types';
import type { FogLike } from '../wildlife/wildlifeView';
import { ANIM_FRAMES, frameIndex, unitSheetLayout } from '../../../iso/art/units/layout';
import { corpseFrom, loadLook, type BodyLike } from './carryView';

const V = unitSheetLayout('villager');
const B = unitSheetLayout('fishing_boat');

function body(frame: number, over: Partial<BodyLike> = {}): BodyLike {
  return {
    x: 100,
    y: 200,
    depth: 50,
    alpha: 1,
    visible: true,
    flipX: false,
    originY: 0.8,
    frame: { name: String(frame) },
    texture: { key: 'unit~villager' },
    ...over,
  };
}

const wood = (carrying: number) => ({ carryingType: 'wood' as const, carrying, capacity: 10 });

describe('loadLook', () => {
  it('a walking villager with a small wood load rides the stride on its shoulder', () => {
    const k = frameIndex(V, 1, 'walk', 2);
    const look = loadLook('villager', wood(4), 'berries', body(k));
    const slot = LOADS.villager[1]!;
    expect(look).not.toBeNull();
    expect(look!.frame).toBe(loadFrame('wood', 'small', slot.view));
    expect(look!.x).toBe(100 + slot.dx);
    expect(look!.y).toBe(200 + slot.dy - LOADS.walkBobPx[2]!);
    expect(look!.flip).toBe(false);
  });

  it('above half the capacity the big look shows', () => {
    const k = frameIndex(V, 1, 'walk', 2);
    expect(loadLook('villager', wood(10), 'berries', body(k))!.frame).toBe(loadFrame('wood', 'big', LOADS.villager[1]!.view));
  });

  it('flipX mirrors the offset about the body', () => {
    const k = frameIndex(V, 1, 'walk', 2);
    const look = loadLook('villager', wood(4), 'berries', body(k, { flipX: true }))!;
    expect(look.x).toBe(100 - LOADS.villager[1]!.dx);
    expect(look.flip).toBe(true);
  });

  it('nothing to show: empty, no body, hidden, faded, placeholder, swinging', () => {
    const k = frameIndex(V, 1, 'walk', 2);
    expect(loadLook('villager', wood(0), 'berries', body(k))).toBeNull();
    expect(loadLook('villager', wood(4), 'berries', undefined)).toBeNull();
    expect(loadLook('villager', wood(4), 'berries', body(k, { visible: false }))).toBeNull();
    expect(loadLook('villager', wood(4), 'berries', body(k, { alpha: 0 }))).toBeNull();
    expect(loadLook('villager', wood(4), 'berries', body(0, { texture: { key: '__DEFAULT' } }))).toBeNull();
    expect(loadLook('villager', wood(4), 'berries', body(frameIndex(V, 1, 'work', 1)))).toBeNull();
  });

  it('carries the body alpha', () => {
    const k = frameIndex(V, 0, 'idle', 0);
    expect(loadLook('villager', wood(4), 'berries', body(k, { alpha: 0.4 }))!.alpha).toBe(0.4);
  });

  it('food follows its source: grain from a farm, berries otherwise', () => {
    const k = frameIndex(V, 0, 'idle', 0);
    const food = { carryingType: 'food' as const, carrying: 3, capacity: 10 };
    expect(loadLook('villager', food, 'farm', body(k))!.frame).toBe(loadFrame('grain', 'small', LOADS.villager[0]!.view));
    expect(loadLook('villager', food, 'berries', body(k))!.frame).toBe(loadFrame('berries', 'small', LOADS.villager[0]!.view));
  });

  it('a fishing boat hauling with fish shows the heap on deck, above the body', () => {
    const k = frameIndex(B, 2, 'work', 1);
    const fish = { carryingType: 'food' as const, carrying: 12, capacity: 15 };
    const look = loadLook('fishing_boat', fish, 'berries', body(k, { texture: { key: 'unit~fishing_boat' } }))!;
    expect(look.frame).toBe(loadFrame('fish', 'big', 'across'));
    expect(look.depth).toBeGreaterThan(50 + 0.0001);
    expect(look.x).toBe(100 + LOADS.boat[2]!.dx);
    expect(look.y).toBe(200 + LOADS.boat[2]!.dy);
  });

  it('behind slots sit below the body, front slots above its team mask', () => {
    const behind = LOADS.villager.findIndex((s) => s.behind);
    const front = LOADS.villager.findIndex((s) => !s.behind);
    const lb = loadLook('villager', wood(4), 'berries', body(frameIndex(V, behind, 'idle', 0)))!;
    const lf = loadLook('villager', wood(4), 'berries', body(frameIndex(V, front, 'idle', 0)))!;
    expect(lb.depth).toBeLessThan(50);
    expect(lf.depth).toBeGreaterThan(50 + 0.0001);
  });

  it('trade carts never show a load', () => {
    expect(loadLook('trade_cart', { carryingType: 'gold', carrying: 5, capacity: 10 }, 'berries', body(0, { texture: { key: 'unit~trade_cart' } }))).toBeNull();
  });
});

describe('corpseFrom', () => {
  const S = unitSheetLayout('swordsman');
  const lastFall = frameIndex(S, 2, 'death', ANIM_FRAMES.death - 1);
  const sword = (over: Partial<BodyLike> = {}): BodyLike =>
    body(lastFall, { texture: { key: 'unit_swordsman~chungarian' }, flipX: true, originY: 0.7, ...over });
  const seeAll: FogLike = { isVisible: () => true };
  const dying = (unitType: UnitType = 'swordsman') => ({
    unit: { unitType },
    position: { tx: 10.4, ty: 12.6 },
    dying: { sinceMs: 0 },
    owner: { playerId: 2 },
  });

  it('the last death frame of a visible dying swordsman on a visible tile becomes a corpse just below it', () => {
    const c = corpseFrom(dying(), sword(), seeAll, 0xff8040);
    expect(c).toEqual({
      key: 'unit_swordsman~chungarian',
      maskKey: teamMaskKey('unit_swordsman~chungarian'),
      frame: lastFall,
      flip: true,
      x: 100,
      y: 200,
      originY: 0.7,
      depth: 50 - REMAINS.depthBelow,
      tile: { tx: 10, ty: 13 },
      team: darken(0xff8040, REMAINS.teamDarken),
    });
  });

  it('not yet: an earlier fall frame, or the idle frame an unpainted fall shows', () => {
    expect(corpseFrom(dying(), sword({ frame: { name: String(frameIndex(S, 2, 'death', 2)) } }), seeAll, 0)).toBeNull();
    expect(corpseFrom(dying(), sword({ frame: { name: String(frameIndex(S, 2, 'idle', 0)) } }), seeAll, 0)).toBeNull();
  });

  it('no corpse: king, galley, living unit, hidden body, placeholder, no body', () => {
    const G = unitSheetLayout('galley');
    const galleyFall = frameIndex(G, 0, 'death', ANIM_FRAMES.death - 1);
    expect(corpseFrom(dying('king'), sword(), seeAll, 0)).toBeNull();
    expect(corpseFrom(dying('galley'), sword({ frame: { name: String(galleyFall) } }), seeAll, 0)).toBeNull();
    const { dying: _d, ...alive } = dying();
    expect(corpseFrom(alive, sword(), seeAll, 0)).toBeNull();
    expect(corpseFrom(dying(), sword({ visible: false }), seeAll, 0)).toBeNull();
    expect(corpseFrom(dying(), sword({ texture: { key: '__DEFAULT' } }), seeAll, 0)).toBeNull();
    expect(corpseFrom(dying(), undefined, seeAll, 0)).toBeNull();
  });

  it('an explored but not visible tile leaves none', () => {
    const fog: FogLike = { isVisible: (tx, ty) => !(tx === 10 && ty === 13) };
    expect(corpseFrom(dying(), sword(), fog, 0)).toBeNull();
  });
});

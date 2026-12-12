import { describe, expect, it } from 'vitest';
import { ALERTS } from '../config/constants';
import type { Entity } from '../ecs/components';
import { createEcsWorld, type EcsWorld } from '../ecs/world';
import type { TileCoord } from '../iso/coordinates';
import { createUiStore } from '../ui/store';
import { AlertCursor, AttackAlerts, type AttackAlert } from './attackAlerts';

const HUMAN = 1;
let nextId = 1;
const unit = (world: EcsWorld, tx: number, ty: number, playerId = HUMAN): Entity =>
  world.add({ id: nextId++, position: { tx, ty }, unit: { unitType: 'swordsman' }, health: { current: 40, max: 40 }, owner: { playerId } });
const house = (world: EcsWorld, tx: number, ty: number): Entity =>
  world.add({
    id: nextId++,
    position: { tx, ty },
    building: { type: 'house', footprint: { width: 2, height: 2 } },
    health: { current: 500, max: 500 },
    owner: { playerId: HUMAN },
  } as Entity);

function setup(camera: TileCoord = { tx: 10, ty: 10 }) {
  const world = createEcsWorld();
  const raised: AttackAlert[] = [];
  const alerts = new AttackAlerts(world, HUMAN, () => camera, (a) => void raised.push(a));
  return { world, raised, alerts };
}

const hit = (e: Entity, n = 3): void => void (e.health!.current -= n);

describe('attack alerts (M29)', () => {
  it('a hit far from the camera raises one; a hit near it, healing and a first sighting do not', () => {
    const { world, raised, alerts } = setup();
    const far = unit(world, 40, 40);
    const near = unit(world, 12, 10);
    hit(far); // before the first look: no previous hp, no alert
    alerts.update(0);
    expect(raised).toHaveLength(0);
    hit(near);
    far.health!.current += 5;
    alerts.update(100);
    expect(raised).toHaveLength(0);
    hit(far);
    alerts.update(200);
    expect(raised).toEqual([{ at: { tx: 40, ty: 40 }, atMs: 200, building: false }]);
  });

  it("another player's losses never alert the human", () => {
    const { world, raised, alerts } = setup();
    const foe = unit(world, 40, 40, 2);
    alerts.update(0);
    hit(foe);
    alerts.update(100);
    expect(raised).toHaveLength(0);
  });

  it('a building alert points at its footprint centre and says it is a building', () => {
    const { world, raised, alerts } = setup();
    const h = house(world, 40, 40);
    alerts.update(0);
    hit(h);
    alerts.update(50);
    expect(raised).toEqual([{ at: { tx: 40.5, ty: 40.5 }, atMs: 50, building: true }]);
  });

  it('two fronts hit in one frame raise one alert (minGapMs)', () => {
    const { world, raised, alerts } = setup();
    const a = unit(world, 40, 40);
    const c = unit(world, 40, 80);
    alerts.update(0);
    hit(a);
    hit(c);
    alerts.update(100);
    expect(raised).toHaveLength(1);
  });

  it('the same zone stays quiet for zoneCooldownMs; another zone alerts after minGapMs', () => {
    const { world, raised, alerts } = setup();
    const a = unit(world, 40, 40);
    const b = unit(world, 43, 40); // same zone
    const c = unit(world, 40, 80); // far from both
    alerts.update(0);
    hit(a);
    alerts.update(100);
    expect(raised.map((r) => r.at)).toEqual([{ tx: 40, ty: 40 }]);
    hit(c); // another zone, but within minGapMs
    alerts.update(100 + ALERTS.minGapMs - 1);
    expect(raised).toHaveLength(1);
    hit(b);
    hit(c);
    alerts.update(100 + ALERTS.minGapMs);
    expect(raised.map((r) => r.at)).toEqual([{ tx: 40, ty: 40 }, { tx: 40, ty: 80 }]);
    hit(b);
    alerts.update(100 + ALERTS.zoneCooldownMs - 1);
    expect(raised).toHaveLength(2);
    hit(b);
    alerts.update(100 + ALERTS.zoneCooldownMs);
    expect(raised.map((r) => r.at)).toContainEqual({ tx: 43, ty: 40 });
  });

  it('a unit converted to the human is first seen then, not hurt', () => {
    const { world, raised, alerts } = setup();
    const u = unit(world, 40, 40, 2);
    alerts.update(0);
    u.owner!.playerId = HUMAN;
    u.health!.current = 10;
    alerts.update(100);
    expect(raised).toHaveLength(0);
  });

  it('the UI store keeps the newest ALERTS.history alerts', () => {
    const ui = createUiStore();
    for (let i = 0; i < ALERTS.history + 2; i++) ui.getState().pushAlert({ at: { tx: i, ty: 0 }, atMs: i, building: false });
    const kept = ui.getState().alerts;
    expect(kept).toHaveLength(ALERTS.history);
    expect(kept[kept.length - 1]?.at.tx).toBe(ALERTS.history + 1);
  });
});

describe('alert cursor (M29)', () => {
  const at = (tx: number, atMs: number): AttackAlert => ({ at: { tx, ty: 0 }, atMs, building: false });

  it('walks newest to oldest, wrapping; stale alerts drop out', () => {
    const c = new AlertCursor();
    const list = [at(1, 0), at(2, 1000), at(3, 2000)];
    expect([c.next(list, 3000), c.next(list, 3000), c.next(list, 3000), c.next(list, 3000)].map((a) => a?.at.tx)).toEqual([3, 2, 1, 3]);
    // Past keepMs the first alert is gone.
    const later = new AlertCursor();
    expect([later.next(list, ALERTS.keepMs + 500), later.next(list, ALERTS.keepMs + 500), later.next(list, ALERTS.keepMs + 500)].map((a) => a?.at.tx)).toEqual([3, 2, 3]);
    expect(new AlertCursor().next(list, 2000 + ALERTS.keepMs)).toBeNull();
    expect(new AlertCursor().next([], 0)).toBeNull();
  });

  it('a new alert restarts the walk at the newest', () => {
    const c = new AlertCursor();
    const list = [at(1, 0), at(2, 1000)];
    expect(c.next(list, 1500)?.at.tx).toBe(2);
    expect(c.next(list, 1500)?.at.tx).toBe(1);
    expect(c.next([...list, at(9, 1600)], 1700)?.at.tx).toBe(9);
  });
});

describe('attack alerts: not attacks (M29 review)', () => {
  it('deleting an own building far away raises no alert; the king is left to KingWatch', async () => {
    const { gameEvents } = await import('./events');
    const { world, raised, alerts } = setup();
    const h = house(world, 40, 40);
    const king = world.add({ id: nextId++, position: { tx: 60, ty: 60 }, unit: { unitType: 'king' }, health: { current: 80, max: 80 }, owner: { playerId: HUMAN } } as Entity);
    alerts.update(0);
    h.health!.current = 0;
    gameEvents.emit('buildingDeleted', { playerId: HUMAN, entityId: h.id!, buildingType: 'house' });
    hit(king);
    alerts.update(100);
    expect(raised).toHaveLength(0);
    alerts.destroy();
  });

  it('a zone stays quiet for zoneCooldownMs even after more than ALERTS.history other alerts', () => {
    const { world, raised, alerts } = setup();
    const units = Array.from({ length: ALERTS.history + 1 }, (_, i) => unit(world, 40 + i * 30, 200));
    alerts.update(0);
    units.forEach((u, i) => {
      hit(u);
      alerts.update(100 + i * ALERTS.minGapMs);
    });
    expect(raised).toHaveLength(units.length);
    const first = units[0]!;
    hit(first);
    alerts.update(100 + units.length * ALERTS.minGapMs);
    expect(raised).toHaveLength(units.length);
  });
});

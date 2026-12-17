import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createUnit } from '../../ecs/archetypes/createUnit';
import { createVillager } from '../../ecs/archetypes/villager';
import { createEcsWorld } from '../../ecs/world';
import type { TileCoord } from '../../iso/coordinates';
import { hu } from '../../i18n/hu';
import { createSettingsStore } from '../../ui/settings';
import type { KeyActionHost } from './KeyActions';
import { nextIdleFighter, nextIdleVillager, wireIdleVillager } from './idleVillager';

type Listener = (e: unknown) => void;

function setup() {
  const world = createEcsWorld();
  const v1 = createVillager(world, { tile: { tx: 3, ty: 4 } });
  const busy = createVillager(world, { tile: { tx: 5, ty: 5 } });
  world.addComponent(busy, 'moveIntent', { target: { tx: 9, ty: 9 } });
  const v2 = createVillager(world, { tile: { tx: 12, ty: 7 } });
  createVillager(world, { tile: { tx: 1, ty: 1 }, playerId: 2 });
  const selectedIds: number[][] = [];
  const centred: TileCoord[] = [];
  const notices: string[] = [];
  const listeners = new Set<Listener>();
  const events = new EventEmitter();
  const target = {
    addEventListener: (_t: string, fn: Listener) => void listeners.add(fn),
    removeEventListener: (_t: string, fn: Listener) => void listeners.delete(fn),
  };
  const host: KeyActionHost = { sys: { isActive: () => true }, events: { once: (e, fn) => void events.once(e, fn) } };
  const store = createSettingsStore(null);
  wireIdleVillager(
    host,
    {
      world,
      selection: { selectIds: (ids) => (selectedIds.push([...ids]), ids.length) },
      camera: { centerOnTile: (t) => void centred.push(t) },
      humanId: 1,
      notice: (m) => void notices.push(m),
    },
    { target, store, modalOpen: () => false },
  );
  const press = (code = 'Period', shiftKey = false) => {
    const ev = { code, key: '.', shiftKey, repeat: false, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, prevented: false, preventDefault: () => void (ev.prevented = true) };
    for (const fn of [...listeners]) fn(ev);
    return ev;
  };
  return { world, v1, v2, busy, selectedIds, centred, notices, press, store };
}

describe('idle villager key (M25)', () => {
  it('nextIdleVillager cycles the idle own villagers by id after the last pick', () => {
    const t = setup();
    expect(nextIdleVillager(t.world, 1, null)?.id).toBe(t.v1.id);
    expect(nextIdleVillager(t.world, 1, t.v1.id!)?.id).toBe(t.v2.id);
    expect(nextIdleVillager(t.world, 1, t.v2.id!)?.id).toBe(t.v1.id);
    expect(nextIdleVillager(t.world, 3, null)).toBeNull();
  });

  it('each press selects the next idle villager and centres the camera on it, wrapping', () => {
    const t = setup();
    expect(t.press().prevented).toBe(true);
    t.press();
    t.press();
    expect(t.selectedIds).toEqual([[t.v1.id], [t.v2.id], [t.v1.id]]);
    expect(t.centred).toEqual([{ tx: 3, ty: 4 }, { tx: 12, ty: 7 }, { tx: 3, ty: 4 }]);
    expect(t.notices).toEqual([]);
  });

  it('with none idle, a Hungarian notice and no selection change', () => {
    const t = setup();
    t.world.addComponent(t.v1, 'dying', { ttlMs: 100 });
    t.world.addComponent(t.v2, 'moveIntent', { target: { tx: 1, ty: 2 } });
    t.press();
    expect(t.selectedIds).toEqual([]);
    expect(t.centred).toEqual([]);
    expect(t.notices).toEqual([hu.hud.noIdleVillager]);
  });

  it('follows a rebind of the key', () => {
    const t = setup();
    t.store.getState().rebind('idleVillager', { code: 'KeyI', label: 'I' });
    t.press('Period');
    expect(t.selectedIds).toEqual([]);
    t.press('KeyI');
    expect(t.selectedIds).toEqual([[t.v1.id]]);
  });
});

describe('idle fighters with Shift (M35)', () => {
  function withFighters() {
    const t = setup();
    const s1 = createUnit(t.world, { type: 'swordsman', tile: { tx: 20, ty: 20 }, playerId: 1 });
    const walking = createUnit(t.world, { type: 'archer', tile: { tx: 21, ty: 20 }, playerId: 1 });
    t.world.addComponent(walking, 'moveIntent', { target: { tx: 30, ty: 30 } });
    const galley = createUnit(t.world, { type: 'galley', tile: { tx: 2, ty: 30 }, playerId: 1 });
    createUnit(t.world, { type: 'swordsman', tile: { tx: 25, ty: 25 }, playerId: 2 });
    createUnit(t.world, { type: 'transport', tile: { tx: 3, ty: 30 }, playerId: 1 });
    createUnit(t.world, { type: 'king', tile: { tx: 22, ty: 22 }, playerId: 1 });
    createUnit(t.world, { type: 'monk', tile: { tx: 23, ty: 22 }, playerId: 1 });
    return { ...t, s1, walking, galley };
  }

  it('nextIdleFighter cycles idle own fighters (ships too), not villagers, busy units or foes', () => {
    const t = withFighters();
    const ids = [t.s1.id!, t.galley.id!].sort((a, b) => a - b);
    expect(nextIdleFighter(t.world, 1, null)?.id).toBe(ids[0]);
    expect(nextIdleFighter(t.world, 1, ids[0]!)?.id).toBe(ids[1]);
    expect(nextIdleFighter(t.world, 1, ids[1]!)?.id).toBe(ids[0]);
    expect(nextIdleFighter(t.world, 3, null)).toBeNull();
  });

  it('Shift+key selects idle fighters with their own round; the plain key still gives villagers', () => {
    const t = withFighters();
    const ids = [t.s1.id!, t.galley.id!].sort((a, b) => a - b);
    t.press('Period', true);
    t.press('Period');
    t.press('Period', true);
    t.press('Period', true);
    expect(t.selectedIds).toEqual([[ids[0]], [t.v1.id], [ids[1]], [ids[0]]]);
    expect(t.notices).toEqual([]);
  });

  it('with no idle fighter, its own notice', () => {
    const t = setup();
    expect(t.press('Period', true).prevented).toBe(true);
    expect(t.selectedIds).toEqual([]);
    expect(t.notices).toEqual([hu.hud.noIdleFighter]);
  });
});

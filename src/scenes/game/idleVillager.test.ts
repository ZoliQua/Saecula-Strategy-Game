import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createVillager } from '../../ecs/archetypes/villager';
import { createEcsWorld } from '../../ecs/world';
import type { TileCoord } from '../../iso/coordinates';
import { hu } from '../../i18n/hu';
import { createSettingsStore } from '../../ui/settings';
import type { KeyActionHost } from './KeyActions';
import { nextIdleVillager, wireIdleVillager } from './idleVillager';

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
  const press = (code = 'Period') => {
    const ev = { code, key: '.', repeat: false, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, prevented: false, preventDefault: () => void (ev.prevented = true) };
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

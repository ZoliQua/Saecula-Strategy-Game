import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createBuilding } from '../../ecs/archetypes/building';
import { createUnit } from '../../ecs/archetypes/createUnit';
import type { Entity } from '../../ecs/components';
import { createEcsWorld } from '../../ecs/world';
import type { TileCoord } from '../../iso/coordinates';
import { MapData } from '../../map/MapData';
import { CONTROL_GROUPS } from '../../config/constants';
import { createSettingsStore } from '../../ui/settings';
import type { KeyActionHost } from './KeyActions';
import { wireControlGroups } from './ControlGroups';

type Listener = (e: unknown) => void;

function setup() {
  const world = createEcsWorld();
  const map = new MapData(40, 40);
  const a = createUnit(world, { type: 'swordsman', tile: { tx: 2, ty: 2 }, playerId: 1 });
  const b = createUnit(world, { type: 'archer', tile: { tx: 6, ty: 4 }, playerId: 1 });
  const c = createUnit(world, { type: 'villager', tile: { tx: 10, ty: 10 }, playerId: 1 });
  const barracks = createBuilding(world, { type: 'barracks', origin: { tx: 20, ty: 20 }, playerId: 1, mapData: map });
  const enemy = createUnit(world, { type: 'swordsman', tile: { tx: 30, ty: 30 }, playerId: 2 });

  const selected = new Set<Entity>();
  const selection = {
    getAllSelected: () => [...selected],
    selectIds: (ids: readonly number[]) => {
      selected.clear();
      for (const e of world.with('selectable', 'position')) if (e.id !== undefined && ids.includes(e.id) && !e.dying) selected.add(e);
      return selected.size;
    },
  };
  const select = (...es: Entity[]) => {
    selected.clear();
    for (const e of es) selected.add(e);
  };
  const centred: TileCoord[] = [];
  const camera = { centerOnTile: (t: TileCoord) => void centred.push(t) };

  const listeners = new Set<Listener>();
  const events = new EventEmitter();
  const active = { value: true };
  const modal = { value: false };
  const clock = { now: 1000 };
  const target = {
    addEventListener: (_t: string, fn: Listener) => void listeners.add(fn),
    removeEventListener: (_t: string, fn: Listener) => void listeners.delete(fn),
  };
  const host: KeyActionHost = { sys: { isActive: () => active.value }, events: { once: (e, fn) => void events.once(e, fn) } };
  const store = createSettingsStore(null);
  const press = (o: Partial<KeyboardEvent> & { code: string }) => {
    const e = { key: '', repeat: false, ctrlKey: false, shiftKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, prevented: false, ...o };
    const ev = { ...e, preventDefault: () => void (ev.prevented = true) };
    for (const fn of [...listeners]) fn(ev);
    return ev;
  };
  const off = wireControlGroups(host, { world, selection, camera, humanId: 1 }, { target, store, modalOpen: () => modal.value, now: () => clock.now });
  const ids = () => [...selected].map((e) => e.id).sort((x, y) => (x ?? 0) - (y ?? 0));
  return { world, a, b, c, barracks, enemy, select, selected, ids, centred, press, active, modal, clock, store, listeners, events, off };
}

const advance = (t: { clock: { now: number } }, ms: number) => void (t.clock.now += ms);

describe('control groups (M25)', () => {
  it('Ctrl+digit saves the own units and buildings of the selection; the digit recalls them', () => {
    const t = setup();
    t.select(t.a, t.barracks, t.enemy);
    expect(t.press({ code: 'Digit1', ctrlKey: true }).prevented).toBe(true);
    t.select();
    advance(t, 1000);
    expect(t.press({ code: 'Digit1' }).prevented).toBe(true);
    expect(t.ids()).toEqual([t.a.id, t.barracks.id].sort((x, y) => (x ?? 0) - (y ?? 0)));
    expect(t.centred).toEqual([]);
  });

  it('Ctrl+digit overwrites; Shift+digit adds without duplicates', () => {
    const t = setup();
    t.select(t.a);
    t.press({ code: 'Digit2', ctrlKey: true });
    t.select(t.b);
    t.press({ code: 'Digit2', ctrlKey: true });
    t.select(t.b, t.c);
    t.press({ code: 'Digit2', shiftKey: true });
    t.select();
    t.press({ code: 'Digit2' });
    expect(t.ids()).toEqual([t.b.id, t.c.id]);
  });

  it('pressing the same digit twice within doubleTapMs centres the camera on the group; slower does not', () => {
    const t = setup();
    t.select(t.a, t.b);
    t.press({ code: 'Digit3', ctrlKey: true });
    t.press({ code: 'Digit3' });
    advance(t, CONTROL_GROUPS.doubleTapMs + 1);
    t.press({ code: 'Digit3' });
    expect(t.centred).toEqual([]);
    advance(t, CONTROL_GROUPS.doubleTapMs - 1);
    t.press({ code: 'Digit3' });
    expect(t.centred).toEqual([{ tx: 4, ty: 3 }]);
    // Another digit in between breaks the double tap.
    t.select(t.c);
    t.press({ code: 'Digit4', ctrlKey: true });
    t.press({ code: 'Digit3' });
    t.press({ code: 'Digit4' });
    t.press({ code: 'Digit3' });
    expect(t.centred).toHaveLength(1);
  });

  it('a mouse pick between the two taps breaks the double tap', () => {
    const t = setup();
    t.select(t.a, t.b);
    t.press({ code: 'Digit5', ctrlKey: true });
    t.press({ code: 'Digit5' });
    t.select(t.c);
    advance(t, 50);
    t.press({ code: 'Digit5' });
    expect(t.centred).toEqual([]);
    expect(t.ids()).toEqual([t.a.id, t.b.id].sort((x, y) => (x ?? 0) - (y ?? 0)));
    advance(t, 50);
    t.press({ code: 'Digit5' });
    expect(t.centred).toHaveLength(1);
  });

  it('dead, dying, converted and boarded (removed from the world) members drop out, for good', () => {
    const t = setup();
    const d = createUnit(t.world, { type: 'swordsman', tile: { tx: 1, ty: 1 }, playerId: 1 });
    t.select(t.a, t.b, t.c, d, t.barracks);
    t.press({ code: 'Digit5', ctrlKey: true });
    t.world.addComponent(t.a, 'dying', { ttlMs: 100 });
    t.b.owner!.playerId = 2;
    t.world.remove(t.c);
    t.world.remove(d);
    t.world.add(d); // unloaded from a transport: it stays out of the group
    t.select();
    t.press({ code: 'Digit5' });
    expect(t.ids()).toEqual([t.barracks.id]);
  });

  it('recalling an empty or never-saved group does nothing (the selection stays)', () => {
    const t = setup();
    t.select(t.a);
    t.press({ code: 'Digit7' });
    expect(t.ids()).toEqual([t.a.id]);
    t.world.remove(t.b);
    t.select(t.b);
    t.press({ code: 'Digit6', ctrlKey: true });
    t.select(t.a);
    t.press({ code: 'Digit6' });
    t.press({ code: 'Digit6' });
    expect(t.ids()).toEqual([t.a.id]);
    expect(t.centred).toEqual([]);
  });

  it('a digit bound to a command stays the command’s', () => {
    const t = setup();
    t.store.getState().rebind('home', { code: 'Digit1', label: '1' });
    t.select(t.a);
    expect(t.press({ code: 'Digit1', ctrlKey: true }).prevented).toBe(false);
    t.press({ code: 'Digit2', ctrlKey: true });
    t.select();
    expect(t.press({ code: 'Digit1' }).prevented).toBe(false);
    expect(t.ids()).toEqual([]);
    t.press({ code: 'Digit2' });
    expect(t.ids()).toEqual([t.a.id]);
  });

  it('ignores typing, an open modal, a paused scene, Cmd / Alt, handled presses, repeats, Digit0 and the numpad', () => {
    const t = setup();
    t.select(t.a);
    t.press({ code: 'Digit1', ctrlKey: true, target: { tagName: 'INPUT' } as unknown as EventTarget });
    t.modal.value = true;
    t.press({ code: 'Digit1', ctrlKey: true });
    t.modal.value = false;
    t.active.value = false;
    t.press({ code: 'Digit1', ctrlKey: true });
    t.active.value = true;
    expect(t.press({ code: 'Digit1', metaKey: true }).prevented).toBe(false);
    t.press({ code: 'Digit1', altKey: true, ctrlKey: true });
    t.press({ code: 'Digit1', ctrlKey: true, defaultPrevented: true });
    t.press({ code: 'Digit1', ctrlKey: true, repeat: true });
    t.press({ code: 'Digit0', ctrlKey: true });
    t.press({ code: 'Numpad1', ctrlKey: true });
    t.select(t.b);
    t.press({ code: 'Digit1' });
    t.press({ code: 'Numpad1' });
    expect(t.ids()).toEqual([t.b.id]);
  });

  it('unwires on shutdown and through the returned function', () => {
    const t = setup();
    expect(t.listeners.size).toBe(1);
    t.off();
    expect(t.listeners.size).toBe(0);
    const t2 = setup();
    t2.events.emit('shutdown');
    expect(t2.listeners.size).toBe(0);
  });
});

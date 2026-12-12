import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import type { AudioSink } from '../../audio/AudioManager';
import { createBuilding } from '../../ecs/archetypes/building';
import { createResourceNode } from '../../ecs/archetypes/resource';
import { createUnit } from '../../ecs/archetypes/createUnit';
import { createVillager } from '../../ecs/archetypes/villager';
import type { Entity } from '../../ecs/components';
import type { SelectionSystem } from '../../ecs/systems/SelectionSystem';
import { createMiniSim } from '../../ecs/testing/miniSim';
import { WAYPOINTS } from '../../config/constants';
import { hu } from '../../i18n/hu';
import { createSettingsStore } from '../../ui/settings';
import type { KeyActionHost } from './KeyActions';
import { EngageSystem } from '../../ecs/systems/EngageSystem';
import { selectionStance, setStance } from '../../game/engage';
import { OrderIssuer } from './OrderIssuer';
import { AttackMoveArm, hasOwnFighter, stopUnits, wireOrderKeys } from './orderKeys';

type Listener = (e: unknown) => void;
const selectionOf = (selected: Entity[]) => ({ getAllSelected: () => selected }) as unknown as SelectionSystem;

function issuer(sim: ReturnType<typeof createMiniSim>, selected: Entity[]) {
  const played: string[] = [];
  const sounds: AudioSink = { playSFX: (k) => void played.push(k) };
  return { orders: new OrderIssuer(sim.world, selectionOf(selected), sounds, { map: sim.map }), played };
}

describe('Shift-queued waypoints (M26)', () => {
  it('a walking unit gets the tile appended; an idle one just moves; the queue is capped', () => {
    const sim = createMiniSim(32);
    const a = createUnit(sim.world, { type: 'swordsman', tile: { tx: 2, ty: 2 }, playerId: 1 });
    const { orders, played } = issuer(sim, [a]);
    orders.issueOrders({ tx: 10, ty: 2 }, true);
    expect(a.moveIntent).toEqual({ target: { tx: 10, ty: 2 } });
    expect(a.waypoints).toBeUndefined();
    orders.issueOrders({ tx: 10, ty: 8 }, true);
    orders.issueOrders({ tx: 4, ty: 8 }, true);
    expect(a.moveIntent).toEqual({ target: { tx: 10, ty: 2 } });
    expect(a.waypoints).toEqual([
      { tx: 10, ty: 8 },
      { tx: 4, ty: 8 },
    ]);
    for (let i = 0; i < WAYPOINTS.max + 3; i++) orders.issueOrders({ tx: 20, ty: i }, true);
    expect(a.waypoints).toHaveLength(WAYPOINTS.max);
    expect(played.every((p) => p === 'unit_move')).toBe(true);
    // Without Shift: a fresh move, the queue gone.
    orders.issueOrders({ tx: 3, ty: 3 });
    expect(a.waypoints).toBeUndefined();
    expect(a.moveIntent).toEqual({ target: { tx: 3, ty: 3 } });
  });

  it('Shift on a target, or for a busy unit, works as a plain command', () => {
    const sim = createMiniSim(32);
    const v = createVillager(sim.world, { tile: { tx: 2, ty: 2 } });
    const tree = createResourceNode(sim.world, { type: 'wood', tile: { tx: 6, ty: 6 }, amount: 100 });
    const { orders } = issuer(sim, [v]);
    orders.issueOrders({ tx: 10, ty: 2 });
    orders.issueOrders({ tx: 6, ty: 6 }, true);
    expect(v.gatherIntent).toEqual({ nodeId: tree.id });
    expect(v.waypoints).toBeUndefined();
    // Gathering: busy, so Shift on empty ground is a plain move.
    orders.issueOrders({ tx: 12, ty: 12 }, true);
    expect(v.gatherIntent).toBeUndefined();
    expect(v.moveIntent).toEqual({ target: { tx: 12, ty: 12 } });
    expect(v.waypoints).toBeUndefined();
  });

  it('the units walk the queue end to end', () => {
    const sim = createMiniSim(32);
    const a = createUnit(sim.world, { type: 'scout', tile: { tx: 2, ty: 2 }, playerId: 1 });
    const { orders } = issuer(sim, [a]);
    orders.issueOrders({ tx: 8, ty: 2 }, true);
    orders.issueOrders({ tx: 8, ty: 8 }, true);
    const engage = new EngageSystem(sim.world, { playerId: 1 });
    sim.run(30_000, 50, () => engage.update(50));
    expect(a.position).toEqual({ tx: 8, ty: 8 });
  });
});

describe('attack-move order (M26)', () => {
  it('sends only the selected own fighters, dropping their orders', () => {
    const sim = createMiniSim(32);
    const sword = createUnit(sim.world, { type: 'swordsman', tile: { tx: 2, ty: 2 }, playerId: 1 });
    sim.world.addComponent(sword, 'waypoints', [{ tx: 5, ty: 5 }]);
    const v = createVillager(sim.world, { tile: { tx: 3, ty: 2 } });
    const foe = createUnit(sim.world, { type: 'swordsman', tile: { tx: 9, ty: 9 }, playerId: 2 });
    const { orders, played } = issuer(sim, [sword, v, foe]);
    expect(orders.issueAttackMove({ tx: 20, ty: 20 })).toBe(1);
    expect(sword.attackMove).toEqual({ target: { tx: 20, ty: 20 } });
    expect(sword.waypoints).toBeUndefined();
    expect([v.attackMove, foe.attackMove]).toEqual([undefined, undefined]);
    expect(played).toEqual(['unit_attack']);
    const none = issuer(sim, [v]);
    expect(none.orders.issueAttackMove({ tx: 1, ty: 1 })).toBe(0);
    expect(none.played).toEqual([]);
  });
});

describe('patrol order (M27)', () => {
  it('sends the selected own fighters back and forth from their own tiles; not one already on the tile', () => {
    const sim = createMiniSim(32);
    const a = createUnit(sim.world, { type: 'swordsman', tile: { tx: 2, ty: 2 }, playerId: 1 });
    const there = createUnit(sim.world, { type: 'archer', tile: { tx: 10, ty: 10 }, playerId: 1 });
    const v = createVillager(sim.world, { tile: { tx: 3, ty: 3 } });
    const foe = createUnit(sim.world, { type: 'swordsman', tile: { tx: 5, ty: 5 }, playerId: 2 });
    sim.world.addComponent(a, 'moveIntent', { target: { tx: 20, ty: 2 } });
    a.movable!.path = [{ tx: 3, ty: 2 }];
    const { orders, played } = issuer(sim, [a, there, v, foe]);
    expect(orders.issuePatrol({ tx: 10, ty: 10 })).toBe(1);
    expect(a.movable!.path).toEqual([]); // the old walk is dropped: the patrol starts here
    expect(a.patrol).toEqual({ a: { tx: 2, ty: 2 }, b: { tx: 10, ty: 10 } });
    expect(a.attackMove).toEqual({ target: { tx: 10, ty: 10 } });
    expect(a.moveIntent).toBeUndefined();
    expect([there.patrol, v.patrol, foe.patrol]).toEqual([undefined, undefined, undefined]);
    expect(played).toEqual(['unit_attack']);
    // Stop drops the patrol too.
    stopUnits(sim.world, [a], 1);
    expect(a.patrol).toBeUndefined();
    expect(a.attackMove).toBeUndefined();
  });
});

describe('stances (M27)', () => {
  it('sets the stance of the selected own fighters only; aggressive removes it; the selection shows the first fighter\'s', () => {
    const sim = createMiniSim(16);
    const v = createVillager(sim.world, { tile: { tx: 2, ty: 2 } });
    const a = createUnit(sim.world, { type: 'swordsman', tile: { tx: 3, ty: 2 }, playerId: 1 });
    const b = createUnit(sim.world, { type: 'archer', tile: { tx: 4, ty: 2 }, playerId: 1 });
    const foe = createUnit(sim.world, { type: 'archer', tile: { tx: 9, ty: 2 }, playerId: 2 });
    expect(selectionStance([v], 1)).toBeNull();
    expect(selectionStance([v, a, b], 1)).toBe('aggressive');
    expect(setStance(sim.world, [v, a, b, foe], 1, 'standGround')).toBe(2);
    expect([v.stance, a.stance, b.stance, foe.stance]).toEqual([undefined, 'standGround', 'standGround', undefined]);
    expect(selectionStance([v, a, b], 1)).toBe('standGround');
    setStance(sim.world, [a], 1, 'defensive');
    expect(selectionStance([a, b], 1)).toBe('defensive');
    setStance(sim.world, [a, b], 1, 'aggressive');
    expect([a.stance, b.stance]).toEqual([undefined, undefined]);
  });
});

describe('hasOwnFighter (M26: an armed attack-move click with none falls through to a selection)', () => {
  it('needs a living own non-villager fighter', () => {
    const sim = createMiniSim(16);
    const v = createVillager(sim.world, { tile: { tx: 2, ty: 2 } });
    const foe = createUnit(sim.world, { type: 'swordsman', tile: { tx: 4, ty: 2 }, playerId: 2 });
    const sword = createUnit(sim.world, { type: 'swordsman', tile: { tx: 3, ty: 2 }, playerId: 1 });
    expect(hasOwnFighter([v, foe], 1)).toBe(false);
    expect(hasOwnFighter([v, sword], 1)).toBe(true);
    sim.world.addComponent(sword, 'dying', { ttlMs: 100 });
    expect(hasOwnFighter([sword], 1)).toBe(false);
  });
});

describe('stop (M26)', () => {
  it('drops every order of the selected own units and halts them on their tile', () => {
    const sim = createMiniSim(32);
    const a = createUnit(sim.world, { type: 'swordsman', tile: { tx: 2, ty: 2 }, playerId: 1 });
    sim.world.addComponent(a, 'attackMove', { target: { tx: 9, ty: 9 } });
    sim.world.addComponent(a, 'waypoints', [{ tx: 5, ty: 5 }]);
    a.movable!.path = [{ tx: 3, ty: 3 }];
    a.movable!.progress = 0.5;
    const foe = createUnit(sim.world, { type: 'swordsman', tile: { tx: 9, ty: 9 }, playerId: 2 });
    sim.world.addComponent(foe, 'moveIntent', { target: { tx: 1, ty: 1 } });
    const house = createBuilding(sim.world, { type: 'house', origin: { tx: 20, ty: 20 }, playerId: 1, mapData: sim.map });
    expect(stopUnits(sim.world, [a, foe, house], 1)).toBe(1);
    expect([a.attackMove, a.waypoints, a.moveIntent]).toEqual([undefined, undefined, undefined]);
    expect(a.movable).toMatchObject({ path: [], progress: 0 });
    expect(foe.moveIntent).toBeDefined();
  });
});

describe('order keys (M26)', () => {
  function setup(selected: Entity[], world = createMiniSim(16).world) {
    const listeners = new Set<Listener>();
    const events = new EventEmitter();
    const target = {
      addEventListener: (_t: string, fn: Listener) => void listeners.add(fn),
      removeEventListener: (_t: string, fn: Listener) => void listeners.delete(fn),
    };
    const host: KeyActionHost = { sys: { isActive: () => true }, events: { once: (e, fn) => void events.once(e, fn) } };
    const modal = { value: false };
    const arm = new AttackMoveArm();
    const notices: string[] = [];
    const store = createSettingsStore(null);
    const off = wireOrderKeys(host, { world, selection: { getAllSelected: () => selected }, humanId: 1, arm, notice: (m) => void notices.push(m) }, { target, store, modalOpen: () => modal.value });
    const press = (code: string, extra: Record<string, unknown> = {}) => {
      const ev = { code, key: '', repeat: false, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null, prevented: false, ...extra, preventDefault: () => void (ev.prevented = true) };
      for (const fn of [...listeners]) fn(ev);
      return ev;
    };
    return { arm, notices, press, modal, off, listeners, store };
  }

  it('Q arms the attack-move only with an own fighter selected, with a notice', () => {
    const sim = createMiniSim(16);
    const v = createVillager(sim.world, { tile: { tx: 2, ty: 2 } });
    const villagersOnly = setup([v], sim.world);
    villagersOnly.press('KeyQ');
    expect(villagersOnly.arm.armed).toBe(false);
    const sword = createUnit(sim.world, { type: 'swordsman', tile: { tx: 3, ty: 2 }, playerId: 1 });
    const t = setup([v, sword], sim.world);
    t.press('KeyQ', { repeat: true });
    expect(t.arm.armed).toBe(false);
    t.press('KeyQ');
    expect(t.arm.armed).toBe(true);
    expect(t.notices).toEqual([hu.hud.attackMoveArmed]);
    // X stops the selection and drops the armed attack-move.
    sim.world.addComponent(sword, 'moveIntent', { target: { tx: 9, ty: 9 } });
    t.press('KeyX');
    expect(t.arm.armed).toBe(false);
    expect(sword.moveIntent).toBeUndefined();
  });

  it('P arms a patrol only with an own fighter selected; the arm remembers which order it holds', () => {
    const sim = createMiniSim(16);
    const v = createVillager(sim.world, { tile: { tx: 2, ty: 2 } });
    const villagersOnly = setup([v], sim.world);
    villagersOnly.press('KeyP');
    expect(villagersOnly.arm.armed).toBe(false);
    const sword = createUnit(sim.world, { type: 'swordsman', tile: { tx: 3, ty: 2 }, playerId: 1 });
    const t = setup([sword], sim.world);
    t.press('KeyP');
    expect(t.arm.mode).toBe('patrol');
    expect(t.notices).toEqual([hu.hud.patrolArmed]);
    t.press('KeyQ');
    expect(t.arm.mode).toBe('attackMove');
    t.arm.disarm();
    expect(t.arm.mode).toBeNull();
  });

  it('typing, a modal card and a rebind are respected; unwires', () => {
    const sim = createMiniSim(16);
    const sword = createUnit(sim.world, { type: 'swordsman', tile: { tx: 3, ty: 2 }, playerId: 1 });
    const t = setup([sword], sim.world);
    t.press('KeyQ', { target: { tagName: 'INPUT' } });
    t.modal.value = true;
    t.press('KeyQ');
    t.modal.value = false;
    expect(t.arm.armed).toBe(false);
    t.store.getState().rebind('attackMove', { code: 'KeyG', label: 'G' });
    t.press('KeyQ');
    expect(t.arm.armed).toBe(false);
    t.press('KeyG');
    expect(t.arm.armed).toBe(true);
    t.off();
    expect(t.listeners.size).toBe(0);
  });
});

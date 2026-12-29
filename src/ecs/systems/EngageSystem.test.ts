import { describe, expect, it } from 'vitest';
import { AUTO_ENGAGE } from '../../config/constants';
import type { Entity } from '../components';
import { createBuilding } from '../archetypes/building';
import { createUnit } from '../archetypes/createUnit';
import { clearUnitOrders } from '../orders';
import { createEcsWorld } from '../world';
import { MapData } from '../../map/MapData';
import type { TeamLookup } from '../../game/diplomacy';
import { EngageSystem, type EngageOptions } from './EngageSystem';
import { convertUnit } from '../../game/convert';

function setup(options: Partial<EngageOptions> = {}) {
  const world = createEcsWorld();
  const map = new MapData(40, 40);
  const system = new EngageSystem(world, { playerId: 1, ...options });
  /** Enough ticks for any unit's staggered first look. */
  const tick = (times = 2) => {
    for (let i = 0; i < times; i++) system.update(AUTO_ENGAGE.scanMs);
  };
  const unit = (type: Parameters<typeof createUnit>[1]['type'], tx: number, ty: number, playerId = 1) => createUnit(world, { type, tile: { tx, ty }, playerId });
  return { world, map, system, tick, unit };
}

const targetOf = (e: Entity) => e.attackIntent?.targetId;

describe('self-defence (M26)', () => {
  it('an idle fighter attacks the nearest seen enemy unit within reach and remembers where it began', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    const far = t.unit('swordsman', 14, 10, 2);
    const near = t.unit('archer', 12, 10, 2);
    t.tick();
    expect(targetOf(me)).toBe(near.id);
    expect(me.engage).toEqual({ anchor: { tx: 10, ty: 10 } });
    expect(far.attackIntent).toBeUndefined(); // only the human's units
  });

  it('looks no further than max(range, radius)', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    t.unit('swordsman', 10 + AUTO_ENGAGE.radius + 1, 10, 2);
    const archer = t.unit('archer', 10, 20);
    const foe = t.unit('scout', 10 + 0, 20 + AUTO_ENGAGE.radius + 1, 2);
    t.tick();
    expect(me.attackIntent).toBeUndefined();
    // An archer's range is above the radius only if the balance says so.
    const reach = Math.max(archer.attacker!.range, AUTO_ENGAGE.radius);
    expect(targetOf(archer)).toBe(reach >= AUTO_ENGAGE.radius + 1 ? foe.id : undefined);
  });

  it('never wakes busy units, nor for buildings, allies, the treaty or what fog hides; villagers only up close', () => {
    const allies: TeamLookup = { teamOf: (id) => (id === 3 ? 1 : id) };
    const t = setup({ teams: allies });
    const villager = t.unit('villager', 5, 5);
    t.unit('swordsman', 5 + AUTO_ENGAGE.villagerRadius + 1, 5, 2);
    const walking = t.unit('swordsman', 20, 5);
    t.world.addComponent(walking, 'moveIntent', { target: { tx: 30, ty: 5 } });
    t.unit('swordsman', 21, 5, 2);
    const nearHouse = t.unit('swordsman', 5, 30);
    createBuilding(t.world, { type: 'house', origin: { tx: 7, ty: 30 }, playerId: 2, mapData: t.map });
    const nearAlly = t.unit('swordsman', 30, 30);
    t.unit('swordsman', 31, 30, 3);
    t.tick();
    expect([villager, walking, nearHouse, nearAlly].map(targetOf)).toEqual([undefined, undefined, undefined, undefined]);

    const truce = setup({ treaty: () => true });
    const a = truce.unit('swordsman', 5, 5);
    truce.unit('swordsman', 6, 5, 2);
    const fog = setup({ canSee: () => false });
    const b = fog.unit('swordsman', 5, 5);
    fog.unit('swordsman', 6, 5, 2);
    truce.tick();
    fog.tick();
    expect([targetOf(a), targetOf(b)]).toEqual([undefined, undefined]);
  });

  it('a melee unit never picks a ship; Gaia stays a target', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    t.unit('galley', 11, 10, 2);
    t.tick();
    expect(me.attackIntent).toBeUndefined();
    const wolf = t.unit('scout', 9, 10, 0);
    t.tick();
    expect(targetOf(me)).toBe(wolf.id);
  });

  it('the leash: a chase past it is dropped, the unit walks back and waits before looking again', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    t.unit('scout', 12, 10, 2);
    t.tick();
    expect(me.engage).toBeDefined();
    me.position = { tx: 10 + AUTO_ENGAGE.leash + 1, ty: 10 };
    t.system.update(1);
    expect(me.attackIntent).toBeUndefined();
    expect(me.engage).toBeUndefined();
    expect(me.moveIntent).toEqual({ target: { tx: 10, ty: 10 } });
    // Back home with the foe still near: the cooldown starts on arrival, so no new look until it is over.
    t.system.update(AUTO_ENGAGE.leashCooldownMs * 3);
    expect(me.attackIntent).toBeUndefined(); // still walking back
    me.position = { tx: 10, ty: 10 };
    t.world.removeComponent(me, 'moveIntent');
    t.system.update(1);
    t.system.update(AUTO_ENGAGE.leashCooldownMs - 10);
    expect(me.attackIntent).toBeUndefined();
    t.tick();
    expect(me.attackIntent).toBeDefined();
  });

  it('a fight the combat system turned into a breach is dropped: self-defence never starts a siege', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    const foe = t.unit('scout', 12, 10, 2);
    t.tick();
    const wall = createBuilding(t.world, { type: 'wall', origin: { tx: 11, ty: 11 }, playerId: 2, mapData: t.map });
    me.attackIntent!.resumeTargetId = foe.id!;
    me.attackIntent!.targetId = wall.id!;
    t.system.update(1);
    expect(me.attackIntent).toBeUndefined();
    expect(me.engage).toBeUndefined();
  });

  it('a fight that stalls (no step, out of range) is dropped; one in range is not', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    t.unit('scout', 13, 10, 2);
    t.tick();
    expect(me.attackIntent).toBeDefined();
    t.system.update(AUTO_ENGAGE.stallMs / 2);
    expect(me.attackIntent).toBeDefined();
    t.system.update(AUTO_ENGAGE.stallMs);
    expect(me.attackIntent).toBeUndefined();
    expect(me.moveIntent).toBeUndefined(); // already at its post
    const t2 = setup();
    const fighter = t2.unit('swordsman', 10, 10);
    t2.unit('scout', 11, 10, 2);
    t2.tick();
    t2.system.update(AUTO_ENGAGE.stallMs * 2);
    t2.system.update(AUTO_ENGAGE.stallMs * 2);
    expect(fighter.attackIntent).toBeDefined();
  });

  it('a finished fight drops engage; a player order has no leash', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    const foe = t.unit('scout', 12, 10, 2);
    t.tick();
    t.world.removeComponent(me, 'attackIntent'); // the combat system ended it
    t.world.remove(foe);
    t.system.update(1);
    expect(me.engage).toBeUndefined();
    const ordered = t.unit('swordsman', 30, 30);
    const quarry = t.unit('scout', 35, 30, 2);
    t.world.addComponent(ordered, 'attackIntent', { targetId: quarry.id! });
    ordered.position = { tx: 1, ty: 30 };
    t.tick();
    expect(targetOf(ordered)).toBe(quarry.id);
  });
});

describe('attack-move (M26)', () => {
  it('walks to the target, fights on the way (units before buildings, never a wall), then marches on', () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.world.addComponent(me, 'attackMove', { target: { tx: 30, ty: 5 } });
    t.tick(1);
    expect(me.moveIntent).toEqual({ target: { tx: 30, ty: 5 } });
    // Walking: a wall in reach is ignored, a building is fought when no unit is near, a unit first.
    t.world.removeComponent(me, 'moveIntent');
    me.movable!.path = [{ tx: 6, ty: 5 }];
    me.position = { tx: 15, ty: 5 };
    createBuilding(t.world, { type: 'wall', origin: { tx: 17, ty: 5 }, playerId: 2, mapData: t.map });
    t.tick();
    expect(me.attackIntent).toBeUndefined();
    const house = createBuilding(t.world, { type: 'house', origin: { tx: 18, ty: 7 }, playerId: 2, mapData: t.map });
    const foe = t.unit('scout', 19, 4, 2);
    t.tick();
    expect(targetOf(me)).toBe(foe.id);
    expect(me.movable!.path).toEqual([]);
    expect(me.attackMove).toBeDefined();
    t.world.remove(foe);
    t.world.removeComponent(me, 'attackIntent');
    t.tick();
    expect(targetOf(me)).toBe(house.id);
    t.world.remove(house);
    t.world.removeComponent(me, 'attackIntent');
    t.tick();
    expect(me.moveIntent).toEqual({ target: { tx: 30, ty: 5 } });
  });

  it('ends on the target tile, or where a fresh move brought it no further', () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.world.addComponent(me, 'attackMove', { target: { tx: 5, ty: 5 } });
    t.tick(1);
    expect(me.attackMove).toBeUndefined();
    const stuck = t.unit('swordsman', 20, 20);
    t.world.addComponent(stuck, 'attackMove', { target: { tx: 39, ty: 39 } });
    t.tick(1);
    t.world.removeComponent(stuck, 'moveIntent'); // path finding found no way closer
    t.tick(1);
    expect(stuck.attackMove).toBeUndefined();
    expect(stuck.moveIntent).toBeUndefined();
  });

  it('a non-fighter (a villager) just walks there', () => {
    const t = setup();
    const v = t.unit('villager', 5, 5);
    t.unit('scout', 6, 5, 2);
    t.world.addComponent(v, 'attackMove', { target: { tx: 20, ty: 5 } });
    t.tick();
    expect(v.attackIntent).toBeUndefined();
    expect(v.moveIntent).toEqual({ target: { tx: 20, ty: 5 } });
  });
});

describe('waypoints (M26)', () => {
  it('a unit whose move ended walks to its queued tiles in order', () => {
    const t = setup();
    const me = t.unit('villager', 5, 5);
    t.world.addComponent(me, 'waypoints', [{ tx: 8, ty: 5 }, { tx: 8, ty: 9 }]);
    me.movable!.path = [{ tx: 6, ty: 5 }];
    t.system.update(1);
    expect(me.moveIntent).toBeUndefined();
    me.movable!.path = [];
    t.system.update(1);
    expect(me.moveIntent).toEqual({ target: { tx: 8, ty: 5 } });
    expect(me.waypoints).toEqual([{ tx: 8, ty: 9 }]);
    t.world.removeComponent(me, 'moveIntent');
    t.system.update(1);
    expect(me.moveIntent).toEqual({ target: { tx: 8, ty: 9 } });
    expect(me.waypoints).toBeUndefined();
  });

  it('a unit with waypoints is not idle; any new order clears every M26 order', () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.unit('scout', 6, 5, 2);
    t.world.addComponent(me, 'waypoints', [{ tx: 8, ty: 5 }]);
    me.movable!.path = [{ tx: 6, ty: 6 }];
    t.tick();
    expect(me.attackIntent).toBeUndefined();
    t.world.addComponent(me, 'attackMove', { target: { tx: 9, ty: 9 } });
    t.world.addComponent(me, 'engage', { anchor: { tx: 5, ty: 5 } });
    clearUnitOrders(t.world, me);
    expect([me.waypoints, me.attackMove, me.engage]).toEqual([undefined, undefined, undefined]);
  });
});

describe('stances (M27)', () => {
  it('defensive looks only within max(range, defensiveRadius); stand-ground only within range', () => {
    const t = setup();
    const aggressive = t.unit('swordsman', 5, 5);
    t.unit('scout', 5 + AUTO_ENGAGE.defensiveRadius + 1, 5, 2);
    const defensive = t.unit('swordsman', 5, 20);
    t.world.addComponent(defensive, 'stance', 'defensive');
    t.unit('scout', 5 + AUTO_ENGAGE.defensiveRadius + 1, 20, 2);
    const near = t.unit('swordsman', 20, 20);
    t.world.addComponent(near, 'stance', 'defensive');
    const nearFoe = t.unit('scout', 20 + AUTO_ENGAGE.defensiveRadius, 20, 2);
    const ground = t.unit('swordsman', 30, 5);
    t.world.addComponent(ground, 'stance', 'standGround');
    t.unit('scout', 32, 5, 2);
    const groundArcher = t.unit('archer', 30, 30);
    t.world.addComponent(groundArcher, 'stance', 'standGround');
    const inRange = t.unit('scout', 30 + groundArcher.attacker!.range, 30, 2);
    t.tick();
    expect(aggressive.attackIntent).toBeDefined();
    expect(defensive.attackIntent).toBeUndefined();
    expect(targetOf(near)).toBe(nearFoe.id);
    expect(ground.attackIntent).toBeUndefined();
    expect(targetOf(groundArcher)).toBe(inRange.id);
  });

  it('defensive drops a chase past its shorter leash and walks back', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    t.world.addComponent(me, 'stance', 'defensive');
    t.unit('scout', 11, 10, 2);
    t.tick();
    expect(me.engage).toBeDefined();
    me.position = { tx: 10 + AUTO_ENGAGE.defensiveLeash, ty: 10 };
    t.system.update(1);
    expect(me.attackIntent).toBeDefined();
    me.position = { tx: 10 + AUTO_ENGAGE.defensiveLeash + 1, ty: 10 };
    t.system.update(1);
    expect(me.attackIntent).toBeUndefined();
    expect(me.moveIntent).toEqual({ target: { tx: 10, ty: 10 } });
  });

  it('stand-ground lets a target that left its range go, without moving, and answers the next one at once', () => {
    const t = setup();
    const me = t.unit('archer', 10, 10);
    t.world.addComponent(me, 'stance', 'standGround');
    const foe = t.unit('scout', 11, 10, 2);
    t.tick();
    expect(targetOf(me)).toBe(foe.id);
    foe.position = { tx: 10 + me.attacker!.range + 1, ty: 10 };
    me.movable!.path = [{ tx: 11, ty: 10 }];
    t.system.update(1);
    expect(me.attackIntent).toBeUndefined();
    expect(me.movable!.path).toEqual([]);
    expect(me.moveIntent).toBeUndefined();
    foe.position = { tx: 12, ty: 10 };
    t.tick();
    expect(targetOf(me)).toBe(foe.id);
  });

  it('stand-ground steps back to its post if the fight moved it', () => {
    const t = setup();
    const me = t.unit('swordsman', 10, 10);
    t.world.addComponent(me, 'stance', 'standGround');
    t.unit('scout', 11, 10, 2);
    t.tick();
    me.position = { tx: 11, ty: 11 };
    t.system.update(1);
    expect(me.attackIntent).toBeUndefined();
    expect(me.moveIntent).toEqual({ target: { tx: 10, ty: 10 } });
  });

  it('a converted unit starts aggressive for its new owner', () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.world.addComponent(me, 'stance', 'standGround');
    convertUnit(t.world, me, 2, () => 'english');
    expect(me.stance).toBeUndefined();
  });

  it('the stance survives new orders; an attack-move ignores it', () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.world.addComponent(me, 'stance', 'standGround');
    clearUnitOrders(t.world, me);
    expect(me.stance).toBe('standGround');
    t.world.addComponent(me, 'attackMove', { target: { tx: 30, ty: 5 } });
    const foe = t.unit('scout', 5 + AUTO_ENGAGE.radius, 5, 2);
    t.tick();
    expect(targetOf(me)).toBe(foe.id);
    me.position = { tx: 8, ty: 5 }; // chased past a stand-ground leash: an attack-move keeps the aggressive one
    t.system.update(1);
    expect(targetOf(me)).toBe(foe.id);
  });
});

describe('patrol (M27)', () => {
  const patrolling = () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.world.addComponent(me, 'patrol', { a: { tx: 5, ty: 5 }, b: { tx: 15, ty: 5 } });
    t.world.addComponent(me, 'attackMove', { target: { tx: 15, ty: 5 } });
    return { t, me };
  };

  it('a patrol without a leg under way (a crafted save) starts its leg toward b', () => {
    const t = setup();
    const me = t.unit('swordsman', 5, 5);
    t.world.addComponent(me, 'patrol', { a: { tx: 5, ty: 5 }, b: { tx: 15, ty: 5 } });
    t.tick(1);
    expect(me.attackMove).toEqual({ target: { tx: 15, ty: 5 } });
    expect(me.moveIntent).toEqual({ target: { tx: 15, ty: 5 } });
  });

  it('goes back and forth between its two ends', () => {
    const { t, me } = patrolling();
    t.tick(1);
    expect(me.moveIntent).toEqual({ target: { tx: 15, ty: 5 } });
    t.world.removeComponent(me, 'moveIntent');
    me.position = { tx: 15, ty: 5 };
    t.tick(1);
    expect(me.attackMove).toEqual({ target: { tx: 5, ty: 5 } });
    t.tick(1);
    expect(me.moveIntent).toEqual({ target: { tx: 5, ty: 5 } });
    t.world.removeComponent(me, 'moveIntent');
    me.position = { tx: 5, ty: 5 };
    t.tick(2);
    expect(me.attackMove).toEqual({ target: { tx: 15, ty: 5 } });
    expect(me.patrol).toBeDefined();
  });

  it('fights on the way and then marches on', () => {
    const { t, me } = patrolling();
    t.tick(1);
    t.world.removeComponent(me, 'moveIntent');
    me.position = { tx: 10, ty: 5 };
    const foe = t.unit('scout', 11, 5, 2);
    t.tick();
    expect(targetOf(me)).toBe(foe.id);
    expect(me.patrol).toBeDefined();
    t.world.remove(foe); // the foe fell
    t.world.removeComponent(me, 'attackIntent');
    t.tick(2);
    expect(me.moveIntent).toEqual({ target: { tx: 15, ty: 5 } });
  });

  it('a leg that never left its start tile ends the patrol', () => {
    const { t, me } = patrolling();
    t.tick(1);
    t.world.removeComponent(me, 'moveIntent'); // no way toward the far end
    t.tick(2);
    expect(me.patrol).toBeUndefined();
    expect(me.attackMove).toBeUndefined();
    expect(me.moveIntent).toBeUndefined();
  });

  it('a patrol first seen on the tile its leg turns on (a loaded save) turns instead of ending', () => {
    const t = setup();
    const me = t.unit('swordsman', 15, 5);
    t.world.addComponent(me, 'patrol', { a: { tx: 5, ty: 5 }, b: { tx: 15, ty: 5 } });
    t.world.addComponent(me, 'attackMove', { target: { tx: 15, ty: 5 } });
    t.tick(1);
    expect(me.patrol).toBeDefined();
    expect(me.attackMove).toEqual({ target: { tx: 5, ty: 5 } });
  });

  it('a patrolling unit is not idle; a new order or stop clears it', () => {
    const { t, me } = patrolling();
    clearUnitOrders(t.world, me);
    expect(me.patrol).toBeUndefined();
    expect(me.attackMove).toBeUndefined();
  });
});

describe("villagers' self-defence (M35)", () => {
  it('an idle villager attacks an enemy unit within villagerRadius, remembering where it began', () => {
    const t = setup();
    const v = t.unit('villager', 10, 10);
    const foe = t.unit('swordsman', 10 + AUTO_ENGAGE.villagerRadius, 10, 2);
    t.tick();
    expect(targetOf(v)).toBe(foe.id);
    expect(v.engage).toEqual({ anchor: { tx: 10, ty: 10 } });
  });

  it('a working villager, a building, an ally, the treaty and the fog leave it alone', () => {
    const allies: TeamLookup = { teamOf: (id) => (id === 3 ? 1 : id) };
    const t = setup({ teams: allies });
    const working = t.unit('villager', 5, 5);
    t.world.addComponent(working, 'buildCommand', { targetId: 999 });
    t.unit('swordsman', 6, 5, 2);
    const nearHouse = t.unit('villager', 5, 30);
    createBuilding(t.world, { type: 'house', origin: { tx: 6, ty: 30 }, playerId: 2, mapData: t.map });
    const nearAlly = t.unit('villager', 30, 30);
    t.unit('swordsman', 31, 30, 3);
    t.tick();
    expect([working, nearHouse, nearAlly].map(targetOf)).toEqual([undefined, undefined, undefined]);

    const truce = setup({ treaty: () => true });
    const a = truce.unit('villager', 5, 5);
    truce.unit('swordsman', 6, 5, 2);
    const fog = setup({ canSee: () => false });
    const b = fog.unit('villager', 5, 5);
    fog.unit('swordsman', 6, 5, 2);
    truce.tick();
    fog.tick();
    expect([a, b].map(targetOf)).toEqual([undefined, undefined]);
  });

  it('the villager leash: a chase past villagerLeash is dropped and it walks back', () => {
    const t = setup();
    const v = t.unit('villager', 10, 10);
    t.unit('scout', 11, 10, 2);
    t.tick();
    expect(v.attackIntent).toBeDefined();
    v.position = { tx: 10 + AUTO_ENGAGE.villagerLeash, ty: 10 };
    t.system.update(1);
    expect(v.attackIntent).toBeDefined(); // within the leash
    v.position = { tx: 10 + AUTO_ENGAGE.villagerLeash + 1, ty: 10 };
    t.system.update(1);
    expect(v.attackIntent).toBeUndefined();
    expect(v.engage).toBeUndefined();
    expect(v.moveIntent?.target).toEqual({ tx: 10, ty: 10 });
  });

  it('a villager carrying a load does not answer', () => {
    const t = setup();
    const v = t.unit('villager', 10, 10);
    v.gatherer!.carrying = 5;
    t.unit('swordsman', 11, 10, 2);
    t.tick();
    expect(v.attackIntent).toBeUndefined();
  });

  it("only the given player's villagers", () => {
    const t = setup();
    const theirs = t.unit('villager', 10, 10, 2);
    t.unit('swordsman', 11, 10, 1);
    t.tick();
    expect(theirs.attackIntent).toBeUndefined();
  });
});

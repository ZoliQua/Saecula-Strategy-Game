import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { REMAINS } from '../../../config/visualCarry';
import type { Corpse } from './carryView';
import { RemainsLayer } from './RemainsLayer';

interface FakeImage {
  key: string;
  frame: number;
  alpha: number;
  visible: boolean;
  tint: number;
  depth: number;
  flip: boolean;
  origin: [number, number];
  destroyed: boolean;
  alphas: number[];
}

function setup() {
  const made: FakeImage[] = [];
  const make = (key: string, frame: number) => {
    const f: FakeImage = { key, frame, alpha: 1, visible: true, tint: 0xffffff, depth: 0, flip: false, origin: [0.5, 0.5], destroyed: false, alphas: [] };
    made.push(f);
    const api = {
      setTint: (t: number) => ((f.tint = t), api),
      setFlipX: (b: boolean) => ((f.flip = b), api),
      setOrigin: (x: number, y: number) => ((f.origin = [x, y]), api),
      setPosition: () => api,
      setDepth: (d: number) => ((f.depth = d), api),
      setAlpha: (a: number) => ((f.alpha = a), f.alphas.push(a), api),
      setVisible: (v: boolean) => ((f.visible = v), api),
      destroy: () => {
        f.destroyed = true;
      },
    };
    return api as unknown as Phaser.GameObjects.Image;
  };
  return { layer: new RemainsLayer(make), made };
}

let n = 0;
function corpse(over: Partial<Corpse> = {}): Corpse {
  n++;
  return {
    key: 'unit_swordsman~chungarian',
    maskKey: 'unit_swordsman~chungarian#team',
    frame: 17,
    flip: true,
    x: n,
    y: 0,
    originY: 0.7,
    depth: 40,
    tile: { tx: 1, ty: 1 },
    team: 0x804020,
    ...over,
  };
}

const all = () => true;

describe('RemainsLayer', () => {
  it('spawns a darkened body and a darkened team image just above it, flipped and on the body origin', () => {
    const { layer, made } = setup();
    layer.spawn(corpse(), 0);
    const [b, t] = made;
    expect(b).toMatchObject({ key: 'unit_swordsman~chungarian', frame: 17, tint: REMAINS.tint, flip: true, origin: [0.5, 0.7], depth: 40 });
    expect(t).toMatchObject({ key: 'unit_swordsman~chungarian#team', frame: 17, tint: 0x804020, flip: true, origin: [0.5, 0.7] });
    expect(t!.depth).toBeCloseTo(40.0001, 6);
    expect(layer.size).toBe(1);
  });

  it('holds alpha 1 until lifeMs, fades, and destroys both images after lifeMs + fadeMs', () => {
    const { layer, made } = setup();
    layer.spawn(corpse(), 1000);
    layer.update(1000 + REMAINS.lifeMs, all);
    expect(made[0]!.alpha).toBe(1);
    layer.update(1000 + REMAINS.lifeMs + REMAINS.fadeMs / 2, all);
    expect(made[0]!.alpha).toBeCloseTo(0.5);
    expect(made[1]!.alpha).toBeCloseTo(0.5);
    expect(layer.fading).toBe(1);
    layer.update(1000 + REMAINS.lifeMs + REMAINS.fadeMs, all);
    expect(made.every((m) => m.destroyed)).toBe(true);
    expect(layer.size).toBe(0);
  });

  it('an unchanged clock keeps every alpha (pause)', () => {
    const { layer, made } = setup();
    layer.spawn(corpse(), 0);
    const t = REMAINS.lifeMs + 1000;
    layer.update(t, all);
    const a = made[0]!.alpha;
    layer.update(t, all);
    layer.update(t, all);
    expect(made[0]!.alphas.slice(-3)).toEqual([a, a, a]);
  });

  it('hidden corpses age just like shown ones', () => {
    const a = setup();
    const b = setup();
    a.layer.spawn(corpse(), 0);
    b.layer.spawn(corpse(), 0);
    for (const t of [10, REMAINS.lifeMs + 500, REMAINS.lifeMs + 2000]) {
      a.layer.update(t, all);
      b.layer.update(t, () => false);
    }
    expect(b.made[0]!.visible).toBe(false);
    expect(b.made[1]!.visible).toBe(false);
    expect(a.made[0]!.visible).toBe(true);
    expect(b.made[0]!.alphas).toEqual(a.made[0]!.alphas);
  });

  it('dropTexture destroys only the corpses of that sheet, by body or mask key', () => {
    const { layer, made } = setup();
    layer.spawn(corpse(), 0);
    layer.spawn(corpse({ key: 'unit_archer~cenglish', maskKey: 'unit_archer~cenglish#team' }), 0);
    layer.spawn(corpse(), 0);
    expect(layer.dropTexture('unit_swordsman~chungarian')).toBe(2);
    expect(made.filter((m) => m.destroyed).map((m) => m.key).sort()).toEqual([
      'unit_swordsman~chungarian',
      'unit_swordsman~chungarian',
      'unit_swordsman~chungarian#team',
      'unit_swordsman~chungarian#team',
    ]);
    expect(layer.dropTexture('unit_swordsman~chungarian')).toBe(0);
    expect(layer.dropTexture('unit_archer~cenglish#team')).toBe(1);
    expect(made.every((m) => m.destroyed)).toBe(true);
    expect(layer.size).toBe(0);
  });

  it('a big battle keeps at most hardMax corpses and destroys the dropped ones', () => {
    const { layer, made } = setup();
    for (let i = 0; i < REMAINS.hardMax + 10; i++) layer.spawn(corpse(), 5);
    expect(layer.size).toBe(REMAINS.hardMax);
    expect(made.filter((m) => m.destroyed)).toHaveLength(20);
    expect(made.slice(0, 20).every((m) => m.destroyed)).toBe(true);
  });

  it('clear destroys everything', () => {
    const { layer, made } = setup();
    layer.spawn(corpse(), 0);
    layer.spawn(corpse(), 0);
    layer.clear();
    expect(layer.size).toBe(0);
    expect(made.every((m) => m.destroyed)).toBe(true);
  });
});

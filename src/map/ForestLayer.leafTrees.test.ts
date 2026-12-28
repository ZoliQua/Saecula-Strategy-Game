import { describe, expect, it, vi } from 'vitest';

// A stub Phaser: the forest's row objects only need to exist; nothing renders here.
vi.mock('phaser', () => {
  class GameObject {
    depth = 0;
    visible = true;
    pipeline: unknown = null;
    constructor(readonly scene: unknown) {}
    setDepth(d: number): this {
      this.depth = d;
      return this;
    }
    setVisible(v: boolean): this {
      this.visible = v;
      return this;
    }
    setPipeline(p: unknown): this {
      this.pipeline = p;
      return this;
    }
  }
  class Pipeline {}
  return {
    default: {
      GameObjects: { Image: GameObject, Sprite: GameObject, GameObject },
      Renderer: { WebGL: { Pipelines: { MultiPipeline: Pipeline, LightPipeline: Pipeline }, WebGLRenderer: class {}, Utils: {} } },
      Math: { Vector2: class {} },
      WEBGL: 2,
    },
  };
});

const { ForestLayer } = await import('./ForestLayer');
const { TERRAIN } = await import('./TerrainTypes');
const { TREE_VARIANTS } = await import('../iso/art/trees');
const { treePlacement } = await import('./forestLayout');
const { isDeciduous } = await import('../game/wind');
const { FOG_UNEXPLORED } = await import('./FogOfWarData');

const W = 24;
const H = 24;
const map = {
  width: W,
  height: H,
  // Forest everywhere except a clearing.
  getTile: (tx: number, ty: number) => (tx < 4 && ty < 4 ? TERRAIN.grass : TERRAIN.forest),
};

const frame = { cutWidth: 104, cutHeight: 156 };
const scene = {
  textures: { get: () => ({ get: () => frame }), exists: () => false },
  add: { existing: (o: unknown) => o },
  sys: {},
  game: { renderer: { type: 0 } },
  cameras: { main: { zoom: 1 } },
};

type Hit = { x: number; crownY: number; crownW: number; tx: number; ty: number; baseY: number };

function collect(layer: InstanceType<typeof ForestLayer>, view = { x: -1e5, y: -1e5, right: 1e5, bottom: 1e5 }): Hit[] {
  const out: Hit[] = [];
  layer.forEachLeafTree(view, 0, (x, crownY, crownW, tx, ty, baseY) => out.push({ x, crownY, crownW, tx, ty, baseY }));
  return out;
}

describe('ForestLayer.forEachLeafTree (M40 leaves)', () => {
  const layer = new ForestLayer(scene as never, map);
  const all = collect(layer);

  it('yields exactly the standing deciduous trees', () => {
    const want: string[] = [];
    for (let ty = 0; ty < H; ty++)
      for (let tx = 0; tx < W; tx++) {
        if (map.getTile(tx, ty) !== TERRAIN.forest) continue;
        if (isDeciduous(treePlacement(map, tx, ty, TREE_VARIANTS).frame >> 1)) want.push(`${tx},${ty}`);
      }
    expect(want.length).toBeGreaterThan(0);
    expect(all.map((h) => `${h.tx},${h.ty}`).sort()).toEqual(want.sort());
  });

  it('reports the crown above the trunk base and the base y for the depth row', () => {
    for (const h of all) {
      const p = treePlacement(map, h.tx, h.ty, TREE_VARIANTS);
      expect(h.x).toBeCloseTo(p.x, 3);
      expect(h.baseY).toBeCloseTo(p.y, 3);
      expect(h.crownY).toBeLessThan(h.baseY);
      expect(h.crownW).toBeGreaterThan(0);
    }
  });

  it('skips chopped trees, never-explored tiles and trees outside the view', () => {
    const first = all[0]!;
    layer.remove(first.tx, first.ty);
    expect(collect(layer).some((h) => h.tx === first.tx && h.ty === first.ty)).toBe(false);

    const second = all[1]!;
    layer.setFog({ get: (tx: number, ty: number) => (tx === second.tx && ty === second.ty ? FOG_UNEXPLORED : 2) } as never);
    expect(collect(layer).some((h) => h.tx === second.tx && h.ty === second.ty)).toBe(false);

    const pick = all[2]!;
    const tight = collect(layer, { x: pick.x - 1, y: pick.baseY - 1, right: pick.x + 1, bottom: pick.baseY + 1 });
    expect(tight.map((h) => `${h.tx},${h.ty}`)).toEqual([`${pick.tx},${pick.ty}`]);
  });
});

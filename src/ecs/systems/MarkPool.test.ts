import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { MarkPool } from './MarkPool';

function fakeGraphics() {
  const g = { depth: 0, visible: false, cleared: 0 };
  const api = {
    clear: () => (g.cleared++, api),
    setDepth: (d: number) => ((g.depth = d), api),
    setVisible: (v: boolean) => ((g.visible = v), api),
    state: g,
  };
  return api;
}

describe('MarkPool (M28)', () => {
  it('gives each mark its own object at its own depth and hides the unused ones', () => {
    const made: ReturnType<typeof fakeGraphics>[] = [];
    const scene = { add: { graphics: () => { const g = fakeGraphics(); made.push(g); return g as unknown as Phaser.GameObjects.Graphics; } } };
    const pool = new MarkPool(scene);
    pool.begin();
    pool.next(10);
    pool.next(42);
    pool.end();
    expect(made.map((g) => g.state.depth)).toEqual([10, 42]);
    expect(made.every((g) => g.state.visible)).toBe(true);
    pool.begin();
    pool.next(7);
    pool.end();
    expect(made).toHaveLength(2);
    expect(made[0]!.state).toMatchObject({ depth: 7, visible: true, cleared: 2 });
    expect(made[1]!.state.visible).toBe(false);
    expect(pool.size).toBe(1);
  });
});

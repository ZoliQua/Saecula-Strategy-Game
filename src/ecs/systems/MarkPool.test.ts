import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { MarkPool } from './MarkPool';

function fakeGraphics() {
  const g = { depth: 0, visible: false, cleared: 0, destroyed: false };
  const api = {
    clear: () => (g.cleared++, api),
    setDepth: (d: number) => ((g.depth = d), api),
    setVisible: (v: boolean) => ((g.visible = v), api),
    destroy: () => void (g.destroyed = true),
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

  it('gives back the spare objects when a big frame is followed by a small one', () => {
    const made: ReturnType<typeof fakeGraphics>[] = [];
    const scene = { add: { graphics: () => { const g = fakeGraphics(); made.push(g); return g as unknown as Phaser.GameObjects.Graphics; } } };
    const pool = new MarkPool(scene);
    pool.begin();
    for (let i = 0; i < 200; i++) pool.next(i);
    pool.end();
    pool.begin();
    pool.next(1);
    pool.end();
    expect(made.filter((g) => g.state.destroyed)).toHaveLength(200 - MarkPool.keep);
    expect(made.filter((g) => !g.state.destroyed && g.state.visible)).toHaveLength(1);
  });
});

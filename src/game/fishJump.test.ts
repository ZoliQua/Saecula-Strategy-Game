import { describe, expect, it } from 'vitest';
import { FISH_JUMP } from '../config/visualWildlife';
import { FishJumpPlanner, jumpPose } from './fishJump';

describe('FishJumpPlanner', () => {
  it('returns null without candidates', () => {
    const p = new FishJumpPlanner(4);
    for (let t = 0; t < 600000; t += 500) expect(p.update(500, [])).toBeNull();
  });
  it('jumps at about the mean rate, always at a candidate', () => {
    const c = [{ tx: 1, ty: 1 }, { tx: 2, ty: 5 }];
    const p = new FishJumpPlanner(4);
    let n = 0;
    for (let t = 0; t < 600000; t += 500) {
      const r = p.update(500, c);
      if (r) {
        n++;
        expect(c).toContainEqual(r);
      }
    }
    const exp = 600000 / ((FISH_JUMP.everyMs[0] + FISH_JUMP.everyMs[1]) / 2);
    expect(n).toBeGreaterThan(exp * 0.5);
    expect(n).toBeLessThan(exp * 1.5);
  });
});

describe('jumpPose', () => {
  it('ends, and lifts in an arc', () => {
    expect(jumpPose(Math.max(FISH_JUMP.durationMs, FISH_JUMP.ringMs))).toBeNull();
    expect(jumpPose(0)!.lift).toBe(0);
    expect(jumpPose(FISH_JUMP.durationMs / 2)!.lift).toBeCloseTo(FISH_JUMP.arcPx);
    expect(jumpPose(FISH_JUMP.durationMs * 0.25)!.lift).toBeLessThan(FISH_JUMP.arcPx);
    expect(jumpPose(FISH_JUMP.durationMs - 1)!.lift).toBeLessThan(1);
  });
});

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
  const land = FISH_JUMP.durationMs * 0.9;
  it('lifts in an arc and tilts from nose-up to nose-down', () => {
    expect(jumpPose(0)!.lift).toBe(0);
    expect(jumpPose(FISH_JUMP.durationMs / 2)!.lift).toBeCloseTo(FISH_JUMP.arcPx);
    expect(jumpPose(FISH_JUMP.durationMs * 0.25)!.lift).toBeLessThan(FISH_JUMP.arcPx);
    expect(jumpPose(FISH_JUMP.durationMs - 1)!.lift).toBeLessThan(1);
    expect(jumpPose(100)!.tilt).toBeGreaterThan(0);
    expect(jumpPose(FISH_JUMP.durationMs - 100)!.tilt).toBeLessThan(0);
  });
  it('the ring lasts ringMs from splash-down and fades out', () => {
    expect(jumpPose(land - 10)!.ringAlpha).toBe(0);
    expect(jumpPose(land + 1)!.ringAlpha).toBeGreaterThan(0.99);
    const mid = jumpPose(land + FISH_JUMP.ringMs / 2)!;
    expect(mid.ringAlpha).toBeCloseTo(0.5, 1);
    expect(mid.ringScale).toBeGreaterThan(jumpPose(land + 1)!.ringScale);
    expect(jumpPose(land + FISH_JUMP.ringMs - 1)!.ringAlpha).toBeLessThan(0.01);
    expect(jumpPose(land + FISH_JUMP.ringMs)).toBeNull();
    expect(jumpPose(-1)).toBeNull();
  });
  it('drops run during the first part of the ring then settle at 1', () => {
    expect(jumpPose(land - 10)!.dropT).toBe(0);
    expect(jumpPose(land + FISH_JUMP.ringMs * 0.3)!.dropT).toBeCloseTo(0.5, 1);
    expect(jumpPose(land + FISH_JUMP.ringMs * 0.9)!.dropT).toBe(1);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLAGS, WIND } from '../config/visual';
import { advanceWave, flagOffset, flagPose, flagRate } from './flagWave';

const DIR = { x: 0.8, y: 0.6 };

describe('flagRate', () => {
  it('is the calm rate without wind', () => {
    expect(flagRate(0, 1)).toBe(FLAGS.rate.calm);
  });
  it('grows with strength and gust', () => {
    expect(flagRate(0.6, 1)).toBeGreaterThan(flagRate(0.3, 1));
    expect(flagRate(0.6, 1.5)).toBeGreaterThan(flagRate(0.6, 1));
  });
});

describe('advanceWave', () => {
  it('stays in [0, frames) and wraps', () => {
    let w = 0;
    let wrapped = false;
    for (let i = 0; i < 10000; i++) {
      const next = advanceWave(w, 16, 0.5 + 0.5 * Math.sin(i / 50), 1 + 0.3 * Math.cos(i / 17));
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(FLAGS.frames);
      if (next < w) wrapped = true;
      w = next;
    }
    expect(wrapped).toBe(true);
  });
  it('is continuous under a strength ramp', () => {
    const max = flagRate(1, 1 + WIND.gust.amp) * 0.016;
    let w = 0;
    for (let i = 0; i < 600; i++) {
      const next = advanceWave(w, 16, i / 599, 1);
      const d = Math.min(Math.abs(next - w), FLAGS.frames - Math.abs(next - w));
      expect(d).toBeLessThanOrEqual(max + 1e-9);
      w = next;
    }
  });
});

describe('flagPose', () => {
  it('droops and is compressed without wind', () => {
    const p = flagPose(0, 0, DIR, 0, 1);
    expect(p.scaleX).toBeCloseTo(FLAGS.stretch.calm);
    expect(p.rotation).toBeCloseTo(FLAGS.droopRad + FLAGS.tiltFactor * Math.atan2(DIR.y, DIR.x));
  });
  it('is fully out at full wind', () => {
    const p = flagPose(0, 0, DIR, 1, 1);
    expect(p.scaleX).toBeCloseTo(1);
    expect(p.rotation).toBeCloseTo(FLAGS.tiltFactor * Math.atan2(DIR.y, DIR.x));
  });
  it('gives an integer frame in range', () => {
    for (let w = 0; w < 20; w += 0.37) {
      const f = flagPose(w, 3.3, DIR, 0.5, 1).frame;
      expect(Number.isInteger(f)).toBe(true);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(FLAGS.frames);
    }
  });
});

describe('flagOffset', () => {
  it('is deterministic and varied', () => {
    expect(flagOffset(10, 20)).toBe(flagOffset(10, 20));
    const seen = new Set<number>();
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++) {
        const o = flagOffset(i * 40, j * 40);
        expect(o).toBeGreaterThanOrEqual(0);
        expect(o).toBeLessThan(FLAGS.frames);
        seen.add(o);
      }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });
});

describe('source', () => {
  it('has no phaser and no Math.random', () => {
    const src = readFileSync(new URL('./flagWave.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/phaser/i);
    expect(src).not.toContain('Math.random');
  });
});

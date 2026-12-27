import { describe, expect, it } from 'vitest';
import { FrameBudget } from './frameBudget';

describe('FrameBudget', () => {
  it('always allows the first unit of a frame, then only while time is left', () => {
    let now = 100;
    const b = new FrameBudget(1.5, () => now);
    b.begin();
    now = 500; // a slow frame before any snow work
    expect(b.more()).toBe(true);
    now = 501;
    expect(b.more()).toBe(true);
    now = 501.5;
    expect(b.more()).toBe(false);
    // The next frame starts afresh, even with nothing left before.
    b.begin();
    expect(b.more()).toBe(true);
    expect(b.more()).toBe(true);
    now = 503;
    expect(b.more()).toBe(false);
  });
});

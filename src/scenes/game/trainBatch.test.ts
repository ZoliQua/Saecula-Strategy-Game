import { describe, expect, it } from 'vitest';
import { hu } from '../../i18n/hu';
import { batchNotice, trainNotice } from './trainBatch';

describe('batchNotice (M32)', () => {
  it('nothing for a single order or a full batch', () => {
    expect(batchNotice(1, { queued: 0, reason: 'queue-full' })).toBeNull();
    expect(batchNotice(5, { queued: 5 })).toBeNull();
  });

  it('the refusal when none was queued', () => {
    expect(batchNotice(5, { queued: 0, reason: 'queue-full' })).toEqual({ message: hu.hud.queueFull, tone: 'error' });
  });

  it('how many and why when it stopped part-way', () => {
    const n = batchNotice(5, { queued: 2, reason: 'insufficient-resources' });
    expect(n?.tone).toBe('alert');
    expect(n?.message).toBe(hu.hud.batchPartial(2, hu.hud.notEnoughResources));
    expect(n?.message).toContain('2 egység');
  });

  it('a refusal the panel never sends gives no toast', () => {
    expect(batchNotice(5, { queued: 1, reason: 'wrong-trainer' })).toBeNull();
  });
});

describe('trainNotice (M34)', () => {
  it('a single order toasts only when every trainer was busy or full', () => {
    expect(trainNotice(1, { queued: 1 })).toBeNull();
    expect(trainNotice(1, { queued: 0, reason: 'insufficient-resources' })).toBeNull();
    expect(trainNotice(1, { queued: 0, reason: 'queue-full' })).toEqual({ message: hu.hud.queueFull, tone: 'error' });
    expect(trainNotice(1, { queued: 0, reason: 'researching' })).toEqual({ message: hu.hud.researchBusy, tone: 'error' });
  });

  it('a batch is batchNotice', () => {
    const r = { queued: 2, reason: 'pop-cap' } as const;
    expect(trainNotice(5, r)).toEqual(batchNotice(5, r));
  });
});

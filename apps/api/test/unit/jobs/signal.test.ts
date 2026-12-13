import { describe, expect, it } from 'vitest';

import { createOutboxSignal } from '../../../src/jobs/outbox/signal.js';

// Repositories call notify() after a transaction that wrote outbox rows has
// committed; the relay in the same process listens and runs at once.
describe('outbox signal', () => {
  it('calls every listener on notify', () => {
    const signal = createOutboxSignal();
    const calls: string[] = [];
    signal.onNotify(() => void calls.push('relay'));
    signal.onNotify(() => void calls.push('other'));

    signal.notify();

    expect(calls).toEqual(['relay', 'other']);
  });

  it('is fine with no listener (the relay runs in another process)', () => {
    expect(() => createOutboxSignal().notify()).not.toThrow();
  });

  it('never lets a failing listener break the write that notified', () => {
    const signal = createOutboxSignal();
    signal.onNotify(() => {
      throw new Error('relay broken');
    });

    expect(() => signal.notify()).not.toThrow();
  });
});

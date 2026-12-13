import { describe, expect, it } from 'vitest';

import {
  KEEP_COMPLETED_SECONDS,
  KEEP_FAILED_SECONDS,
  QUEUES,
  queueFor,
} from '../../../src/jobs/queues.js';

// backend/background-jobs §4: who decides who to email, and who delivers one email.
describe('queues', () => {
  it('puts each job on its queue', () => {
    expect(queueFor('booking.confirmed')).toBe('notifications');
    expect(queueFor('booking.cancelled')).toBe('notifications');
    expect(queueFor('event.cancelled')).toBe('notifications');
    expect(queueFor('email.send')).toBe('email');
  });

  it('runs notifications 5 at a time, 5 attempts, exponential from 5 s', () => {
    expect(QUEUES.notifications).toMatchObject({
      concurrency: 5,
      attempts: 5,
      backoff: { type: 'exponential', delay: 5_000 },
    });
  });

  it('delivers email 2 at a time, at most 2 a second, 6 attempts, exponential from 30 s', () => {
    expect(QUEUES.email).toMatchObject({
      concurrency: 2,
      limiter: { max: 2, duration: 1_000 },
      attempts: 6,
      backoff: { type: 'exponential', delay: 30_000 },
    });
  });

  it('keeps finished jobs 24 hours and failed ones 7 days', () => {
    expect(KEEP_COMPLETED_SECONDS).toBe(24 * 60 * 60);
    expect(KEEP_FAILED_SECONDS).toBe(7 * 24 * 60 * 60);
  });
});

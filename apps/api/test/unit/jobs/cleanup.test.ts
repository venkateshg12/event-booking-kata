import { afterEach, describe, expect, it, vi } from 'vitest';

import { processCleanup } from '../../../src/jobs/processors/cleanup.js';
import { QUEUES, queueFor } from '../../../src/jobs/queues.js';
import {
  CLEANUP_SCHEDULE,
  msUntilNextCleanup,
  startupCleanupJobId,
} from '../../../src/jobs/schedule.js';
import { startJobs } from '../../../src/jobs/start.js';
import { createFakeJobDeps } from '../../fakes/job.fakes.js';

// backend/background-jobs J6: every night at 03:00 UTC, and once when the jobs start,
// because a free host can be asleep at 03:00.
const HOUR_MS = 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

describe('maintenance queue', () => {
  it('runs the cleanup one at a time, 3 attempts, a minute apart', () => {
    expect(queueFor('maintenance.cleanup')).toBe('maintenance');
    expect(QUEUES.maintenance).toMatchObject({
      concurrency: 1,
      attempts: 3,
      backoff: { type: 'fixed', delay: 60_000 },
    });
  });

  it('is scheduled every night at 03:00 UTC', () => {
    expect(CLEANUP_SCHEDULE).toEqual({ pattern: '0 3 * * *', tz: 'UTC' });
  });
});

describe('msUntilNextCleanup', () => {
  it('waits until 03:00 UTC today when it is earlier', () => {
    expect(msUntilNextCleanup(new Date('2027-03-01T02:00:00.000Z'))).toBe(HOUR_MS);
  });

  it('waits until 03:00 UTC tomorrow when it is 03:00 or later', () => {
    expect(msUntilNextCleanup(new Date('2027-03-01T03:00:00.000Z'))).toBe(24 * HOUR_MS);
    expect(msUntilNextCleanup(new Date('2027-03-01T04:00:00.000Z'))).toBe(23 * HOUR_MS);
  });
});

describe('startupCleanupJobId', () => {
  it('is one id per UTC day, so several processes starting run it once', () => {
    expect(startupCleanupJobId(new Date('2027-03-01T00:10:00.000Z'))).toBe(
      'maintenance-cleanup_startup_2027-03-01',
    );
    expect(startupCleanupJobId(new Date('2027-03-01T23:50:00.000Z'))).toBe(
      'maintenance-cleanup_startup_2027-03-01',
    );
  });
});

describe('maintenance.cleanup', () => {
  it('cleans up as of now and logs what it deleted', async () => {
    const now = new Date('2027-03-01T03:00:00.000Z');
    const calls: Date[] = [];
    const logged: string[] = [];
    const counts = { sessions: 2, links: 1, outbox: 40, sentEmails: 30 };
    const process = processCleanup({
      maintenance: { cleanup: async (at) => (calls.push(at), counts) },
      now: () => now,
      log: (line) => void logged.push(line),
    });

    await process({}, { id: 'job-1' });

    expect(calls).toEqual([now]);
    expect(logged).toEqual([
      'cleanup: 2 sessions, 1 links, 40 outbox rows, 30 sent-email keys deleted',
    ]);
  });
});

describe('startJobs without Redis', () => {
  it('runs the cleanup once at start, then every night at 03:00 UTC', async () => {
    vi.useFakeTimers({ now: new Date('2027-03-01T02:00:00.000Z') });
    const { deps, cleanups } = createFakeJobDeps();
    const jobs = startJobs(deps, { redisUrl: '' });

    await vi.waitFor(() => expect(cleanups).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(cleanups).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);
    expect(cleanups).toHaveLength(3);

    await jobs.stop();
    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);
    expect(cleanups).toHaveLength(3);
  });
});

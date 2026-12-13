import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JobQueue } from '../../../src/jobs/jobQueue.js';
import {
  IDLE_POLL_MS,
  MAX_ATTEMPTS,
  createRelay,
  nextPollDelayMs,
  retryDelayMs,
} from '../../../src/jobs/outbox/relay.js';
import type { OutboxRepository, OutboxRow } from '../../../src/repositories/outbox.repository.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

type Stored = OutboxRow & {
  status: 'PENDING' | 'DISPATCHED' | 'FAILED';
  availableAt: Date;
  lastError: string | null;
};

// The outbox table in memory, with the same rules: only PENDING rows whose
// time has come, oldest first, and a claimed row is not claimed again until
// its lease ends.
const fakeOutbox = () => {
  const rows: Stored[] = [];
  const outbox: OutboxRepository & { rows: Stored[]; claims: number } = {
    rows,
    claims: 0,
    async claim(now, limit, leaseMs) {
      outbox.claims += 1;
      const ready = rows
        .filter((row) => row.status === 'PENDING' && row.availableAt <= now)
        .sort((a, b) => a.availableAt.getTime() - b.availableAt.getTime())
        .slice(0, limit);
      for (const row of ready) row.availableAt = new Date(now.getTime() + leaseMs);
      return ready.map(({ id, type, payload, attempts }) => ({ id, type, payload, attempts }));
    },
    async markDispatched(id) {
      rows.find((row) => row.id === id)!.status = 'DISPATCHED';
    },
    async markRetry(id, attempts, availableAt, error) {
      Object.assign(
        rows.find((row) => row.id === id)!,
        { attempts, availableAt, lastError: error },
      );
    },
    async markFailed(id, attempts, error) {
      Object.assign(
        rows.find((row) => row.id === id)!,
        {
          status: 'FAILED',
          attempts,
          lastError: error,
        },
      );
    },
    async nextAvailableAt() {
      const pending = rows.filter((row) => row.status === 'PENDING');
      if (pending.length === 0) return null;
      return new Date(Math.min(...pending.map((row) => row.availableAt.getTime())));
    },
  };
  return outbox;
};

// A queue that ignores a job id it already has, like BullMQ.
const fakeQueue = () => {
  const jobs = new Map<string, { name: string; payload: unknown }>();
  const queue: JobQueue & { jobs: typeof jobs; adds: number; failing: boolean } = {
    jobs,
    adds: 0,
    failing: false,
    async add(name, payload, { jobId }) {
      queue.adds += 1;
      if (queue.failing) throw new Error('Redis is down');
      if (!jobs.has(jobId)) jobs.set(jobId, { name, payload });
    },
  };
  return queue;
};

let now: Date;
let outbox: ReturnType<typeof fakeOutbox>;
let queue: ReturnType<typeof fakeQueue>;
let logged: string[];

const addRow = (id: string, changes: Partial<Stored> = {}) =>
  outbox.rows.push({
    id,
    type: 'booking.confirmed',
    payload: { bookingId: `booking-${id}` },
    attempts: 0,
    status: 'PENDING',
    availableAt: new Date(now.getTime() - SECOND),
    lastError: null,
    ...changes,
  });

const relay = () =>
  createRelay({ outbox, queue, now: () => now, log: (line) => void logged.push(line) });

beforeEach(() => {
  now = new Date('2027-03-01T10:00:00.000Z');
  outbox = fakeOutbox();
  queue = fakeQueue();
  logged = [];
});

describe('runOnce', () => {
  it('adds each ready row to the queue under the row id, then marks it dispatched', async () => {
    addRow('a');
    addRow('b', { type: 'event.cancelled', payload: { eventId: 'e1' } });

    const result = await relay().runOnce();

    expect(result).toEqual({ claimed: 2 });
    expect([...queue.jobs]).toEqual([
      ['a', { name: 'booking.confirmed', payload: { bookingId: 'booking-a' } }],
      ['b', { name: 'event.cancelled', payload: { eventId: 'e1' } }],
    ]);
    expect(outbox.rows.map((row) => row.status)).toEqual(['DISPATCHED', 'DISPATCHED']);
  });

  it('takes at most 50 rows a run', async () => {
    for (let n = 0; n < 60; n++) addRow(`row-${n}`);

    expect(await relay().runOnce()).toEqual({ claimed: 50 });
    expect(queue.jobs.size).toBe(50);
  });

  it('leaves a row that is not ready yet', async () => {
    addRow('later', { availableAt: new Date(now.getTime() + SECOND) });

    expect(await relay().runOnce()).toEqual({ claimed: 0 });
    expect(queue.adds).toBe(0);
  });

  it('is harmless when a row is added again (a crash before it was marked)', async () => {
    addRow('a');
    await queue.add('booking.confirmed', { bookingId: 'booking-a' }, { jobId: 'a' });

    await relay().runOnce();

    expect(queue.jobs.size).toBe(1);
    expect(outbox.rows[0]!.status).toBe('DISPATCHED');
  });
});

describe('when the queue cannot be reached', () => {
  beforeEach(() => {
    queue.failing = true;
  });

  it('keeps the row, counts the attempt and keeps the error', async () => {
    addRow('a');

    await relay().runOnce();

    expect(outbox.rows[0]).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      availableAt: new Date(now.getTime() + SECOND),
      lastError: 'Redis is down',
    });
  });

  it('waits 1 s, 2 s, 4 s … between attempts, at most 5 minutes', () => {
    expect([1, 2, 3, 4, 9, 10, 19].map(retryDelayMs)).toEqual([
      SECOND,
      2 * SECOND,
      4 * SECOND,
      8 * SECOND,
      256 * SECOND,
      5 * MINUTE,
      5 * MINUTE,
    ]);
  });

  it(`marks the row FAILED after ${MAX_ATTEMPTS} attempts, and logs it`, async () => {
    addRow('a', { attempts: MAX_ATTEMPTS - 1 });

    await relay().runOnce();

    expect(outbox.rows[0]).toMatchObject({ status: 'FAILED', attempts: 20 });
    expect(logged).toEqual([expect.stringMatching(/a.*booking\.confirmed.*Redis is down/)]);
  });

  it('sends everything that waited once the queue is back', async () => {
    addRow('a');
    addRow('b');
    await relay().runOnce();

    queue.failing = false;
    now = new Date(now.getTime() + SECOND);
    await relay().runOnce();

    expect(queue.jobs.size).toBe(2);
    expect(outbox.rows.every((row) => row.status === 'DISPATCHED')).toBe(true);
  });
});

// The accepted change: poll less when there is nothing to do, so a free Neon
// database can scale to zero (it does after 5 minutes without a query).
describe('nextPollDelayMs', () => {
  const at = (ms: number) => new Date(now.getTime() + ms);

  it('runs again at once after a full batch', () => {
    expect(nextPollDelayMs({ claimed: 50, nextAvailableAt: null, now })).toBe(0);
  });

  it('polls again after 1 s while rows are coming', () => {
    expect(nextPollDelayMs({ claimed: 3, nextAvailableAt: null, now })).toBe(SECOND);
  });

  it('waits until the next row is ready', () => {
    expect(nextPollDelayMs({ claimed: 0, nextAvailableAt: at(4 * SECOND), now })).toBe(4 * SECOND);
    expect(nextPollDelayMs({ claimed: 0, nextAvailableAt: at(-SECOND), now })).toBe(0);
  });

  it('sleeps 10 minutes, longer than Neon needs to scale to zero, when nothing waits', () => {
    expect(IDLE_POLL_MS).toBe(10 * MINUTE);
    expect(nextPollDelayMs({ claimed: 0, nextAvailableAt: null, now })).toBe(IDLE_POLL_MS);
    expect(nextPollDelayMs({ claimed: 0, nextAvailableAt: at(60 * MINUTE), now })).toBe(
      IDLE_POLL_MS,
    );
  });
});

describe('start, wake and stop', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs at once, then sleeps while the outbox is empty', async () => {
    const running = relay();

    running.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(outbox.claims).toBe(1);

    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS - SECOND);
    expect(outbox.claims).toBe(1);
    await vi.advanceTimersByTimeAsync(SECOND);
    expect(outbox.claims).toBe(2);

    await running.stop();
  });

  it('runs at once when woken by a write', async () => {
    const running = relay();
    running.start();
    await vi.advanceTimersByTimeAsync(0);

    addRow('a');
    running.wake();
    await vi.advanceTimersByTimeAsync(0);

    expect(queue.jobs.has('a')).toBe(true);
    await running.stop();
  });

  it('keeps running when a run fails, and runs no more once stopped', async () => {
    const running = relay();
    outbox.claim = async () => {
      outbox.claims += 1;
      throw new Error('database down');
    };

    running.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(SECOND);
    expect(outbox.claims).toBeGreaterThanOrEqual(2);
    expect(logged.some((line) => line.includes('database down'))).toBe(true);

    await running.stop();
    const claims = outbox.claims;
    running.wake();
    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS * 2);
    expect(outbox.claims).toBe(claims);
  });
});

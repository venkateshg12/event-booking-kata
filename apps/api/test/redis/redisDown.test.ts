import { afterEach, describe, expect, it, vi } from 'vitest';

import { createBullJobQueue } from '../../src/jobs/jobQueue.js';
import { startWorkers } from '../../src/jobs/workers.js';

// With Redis unreachable, the queues and workers report the outage once and
// still close at once, so a shutdown never waits for the 10 s hard exit.
const UNREACHABLE = 'redis://localhost:6399';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('with Redis unreachable', () => {
  it('the workers close at once', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const workers = startWorkers({ redisUrl: UNREACHABLE, processors: {}, log: () => {} });
    await wait(500);

    const started = Date.now();
    await workers.close();

    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('the queues print no error stacks while Redis stays down, and close at once', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const queue = createBullJobQueue({ redisUrl: UNREACHABLE, prefix: 'test-bull' });

    await wait(1_500);
    const started = Date.now();
    await queue.close();

    expect(errors).not.toHaveBeenCalled();
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

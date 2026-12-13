import { afterEach, describe, expect, it, vi } from 'vitest';

import { createShutdown } from '../../src/utils/process/shutdown.js';

// backend/background-jobs §6 (J7): on SIGTERM, stop taking requests, stop the relay, let
// running jobs finish, close the queues, then the database. In that order,
// each step after the one before, and never longer than 10 seconds.
const setup = (steps: [string, () => Promise<void>][], timeoutMs = 10_000) => {
  const exits: number[] = [];
  const logged: string[] = [];
  const shutdown = createShutdown({
    steps,
    timeoutMs,
    exit: (code) => void exits.push(code),
    log: (line) => void logged.push(line),
  });
  return { shutdown, exits, logged };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('createShutdown', () => {
  it('runs the steps in order, each after the one before, then exits 0', async () => {
    const order: string[] = [];
    const step = (name: string) =>
      [
        name,
        async () => {
          order.push(`${name} start`);
          await new Promise((resolve) => setTimeout(resolve, 5));
          order.push(`${name} end`);
        },
      ] as [string, () => Promise<void>];
    const { shutdown, exits } = setup([step('server'), step('jobs'), step('database')]);

    await shutdown('SIGTERM');

    expect(order).toEqual([
      'server start',
      'server end',
      'jobs start',
      'jobs end',
      'database start',
      'database end',
    ]);
    expect(exits).toEqual([0]);
  });

  it('runs the remaining steps when one fails, logs it, and exits 1', async () => {
    const ran: string[] = [];
    const { shutdown, exits, logged } = setup([
      ['jobs', () => Promise.reject(new Error('Redis is gone'))],
      ['database', async () => void ran.push('database')],
    ]);

    await shutdown('SIGTERM');

    expect(ran).toEqual(['database']);
    expect(logged).toContainEqual(expect.stringContaining('Redis is gone'));
    expect(exits).toEqual([1]);
  });

  it('exits 1 when the steps take longer than the time allowed', async () => {
    vi.useFakeTimers();
    const { shutdown, exits } = setup([['jobs', () => new Promise(() => {})]], 10_000);

    void shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(10_000);

    expect(exits).toEqual([1]);
  });

  it('runs once, however many signals arrive', async () => {
    let runs = 0;
    const { shutdown, exits } = setup([['server', async () => void (runs += 1)]]);

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);

    expect(runs).toBe(1);
    expect(exits).toEqual([0]);
  });

  it('logs the signal it received', async () => {
    const { shutdown, logged } = setup([]);

    await shutdown('SIGTERM');

    expect(logged[0]).toBe('SIGTERM received, shutting down');
  });
});

import { beforeEach, describe, expect, it } from 'vitest';

import {
  createCircuitBreaker,
  type BreakerState,
} from '../../src/utils/resilience/circuitBreaker.js';

// backend/rate-limiting §4: closed → open after 5 failures in a row → half-open after
// 30 s → one probe → closed if it works, open again if not. The fallback
// answers whenever Redis can't, so `run` never throws.
let now: number;
let changes: BreakerState[];
let breaker: ReturnType<typeof createCircuitBreaker>;

beforeEach(() => {
  now = 0;
  changes = [];
  breaker = createCircuitBreaker({
    name: 'test',
    now: () => now,
    onStateChange: (state) => changes.push(state),
  });
});

const ok = async () => 'redis';
const fail = async (): Promise<string> => {
  throw new Error('Redis is down');
};
const fallback = async () => 'memory';

const failTimes = async (times: number) => {
  for (let n = 0; n < times; n++) await breaker.run(fail, fallback);
};

describe('circuit breaker', () => {
  it('starts closed and returns the operation’s answer', async () => {
    expect(breaker.state()).toBe('closed');
    await expect(breaker.run(ok, fallback)).resolves.toBe('redis');
  });

  it('answers with the fallback when the operation fails, without throwing', async () => {
    await expect(breaker.run(fail, fallback)).resolves.toBe('memory');
    expect(breaker.state()).toBe('closed');
  });

  it('opens after 5 failures in a row', async () => {
    await failTimes(4);
    expect(breaker.state()).toBe('closed');

    await failTimes(1);

    expect(breaker.state()).toBe('open');
    expect(changes).toEqual(['open']);
  });

  it('counts failures in a row only: a success starts the count again', async () => {
    await failTimes(4);
    await breaker.run(ok, fallback);
    await failTimes(4);

    expect(breaker.state()).toBe('closed');
  });

  it('while open, never calls the operation', async () => {
    await failTimes(5);
    let calls = 0;

    const answer = await breaker.run(async () => {
      calls += 1;
      return 'redis';
    }, fallback);

    expect(answer).toBe('memory');
    expect(calls).toBe(0);
  });

  it('is half-open 30 s after opening, not before', async () => {
    await failTimes(5);

    now = 29_999;
    expect(breaker.state()).toBe('open');
    now = 30_000;
    expect(breaker.state()).toBe('half-open');
  });

  it('closes when the probe works', async () => {
    await failTimes(5);
    now = 30_000;

    await expect(breaker.run(ok, fallback)).resolves.toBe('redis');

    expect(breaker.state()).toBe('closed');
    expect(changes).toEqual(['open', 'half-open', 'closed']);
  });

  it('opens again for another 30 s when the probe fails', async () => {
    await failTimes(5);
    now = 30_000;

    await expect(breaker.run(fail, fallback)).resolves.toBe('memory');

    expect(breaker.state()).toBe('open');
    now = 59_999;
    expect(breaker.state()).toBe('open');
    now = 60_000;
    expect(breaker.state()).toBe('half-open');
    expect(changes).toEqual(['open', 'half-open', 'open']);
  });

  it('sends only one probe: calls meanwhile get the fallback', async () => {
    await failTimes(5);
    now = 30_000;
    let calls = 0;
    let finish!: () => void;
    const slowProbe = () => {
      calls += 1;
      return new Promise<string>((resolve) => (finish = () => resolve('redis')));
    };

    const probe = breaker.run(slowProbe, fallback);
    const others = await Promise.all([
      breaker.run(slowProbe, fallback),
      breaker.run(slowProbe, fallback),
    ]);
    finish();

    expect(others).toEqual(['memory', 'memory']);
    await expect(probe).resolves.toBe('redis');
    expect(calls).toBe(1);
    expect(breaker.state()).toBe('closed');
  });

  it('reports each change once, not once per call', async () => {
    await failTimes(5);
    await failTimes(20); // still open: no new report

    expect(changes).toEqual(['open']);
  });
});

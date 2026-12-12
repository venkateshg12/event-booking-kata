import { beforeEach, describe, expect, it } from 'vitest';

import { createCircuitBreaker } from '../../../src/utils/resilience/circuitBreaker.js';
import { createMemoryStore } from '../../../src/utils/rateLimiter/memoryStore.js';
import { createResilientStore } from '../../../src/utils/rateLimiter/resilientStore.js';
import type { LimitResult, Policy, RateLimitStore } from '../../../src/utils/rateLimiter/types.js';

const policy: Policy = { name: 'login', limit: 3, windowMs: 60_000 };

// A store standing in for Redis: it can be made to fail, or to hang until
// released, and it counts the calls that reach it.
const fakeRedis = () => {
  const memory = createMemoryStore();
  const fake = {
    failing: false,
    hits: 0,
    resets: 0,
    hold: undefined as Promise<void> | undefined,
    async hit(key: string, p: Policy): Promise<LimitResult> {
      fake.hits += 1;
      if (fake.hold) await fake.hold;
      if (fake.failing) throw new Error('Redis is down');
      return memory.hit(key, p);
    },
    async reset(key: string, p: Policy) {
      fake.resets += 1;
      if (fake.failing) throw new Error('Redis is down');
      return memory.reset(key, p);
    },
  };
  return fake;
};

// The memory fallback, watched.
const watched = (store: RateLimitStore) => {
  const calls = { hits: 0, resets: 0 };
  return {
    calls,
    store: {
      hit: (key: string, p: Policy) => {
        calls.hits += 1;
        return store.hit(key, p);
      },
      reset: (key: string, p: Policy) => {
        calls.resets += 1;
        return store.reset(key, p);
      },
    } satisfies RateLimitStore,
  };
};

let now: number;
let redis: ReturnType<typeof fakeRedis>;
let fallback: ReturnType<typeof watched>;
let store: RateLimitStore;

beforeEach(() => {
  now = 0;
  redis = fakeRedis();
  fallback = watched(createMemoryStore());
  store = createResilientStore({
    primary: redis,
    fallback: fallback.store,
    breaker: createCircuitBreaker({ name: 'rate limiter', now: () => now }),
  });
});

describe('resilient store', () => {
  it('uses Redis while it works, and leaves memory alone', async () => {
    await store.hit('asha', policy);
    await store.hit('asha', policy);

    expect(redis.hits).toBe(2);
    expect(fallback.calls.hits).toBe(0);
  });

  it('answers from memory when Redis fails, without throwing', async () => {
    redis.failing = true;

    const results = [];
    for (let n = 0; n < 4; n++) results.push(await store.hit('asha', policy));

    expect(results.map((result) => result.allowed)).toEqual([true, true, true, false]);
  });

  it('stops calling Redis after 5 failures in a row', async () => {
    redis.failing = true;
    for (let n = 0; n < 5; n++) await store.hit('asha', policy);

    await store.hit('asha', policy);
    await store.hit('asha', policy);

    expect(redis.hits).toBe(5);
  });

  it('goes back to Redis 30 s later, once it works again', async () => {
    redis.failing = true;
    for (let n = 0; n < 5; n++) await store.hit('asha', policy);
    redis.failing = false;
    now = 30_000;

    await store.hit('asha', policy);
    await store.hit('asha', policy);

    expect(redis.hits).toBe(7);
  });

  it('sends one probe at a time to a Redis that may still be down', async () => {
    redis.failing = true;
    for (let n = 0; n < 5; n++) await store.hit('asha', policy);
    redis.failing = false;
    now = 30_000;
    let release!: () => void;
    redis.hold = new Promise((resolve) => (release = resolve));

    const probe = store.hit('asha', policy);
    await Promise.all([store.hit('ravi', policy), store.hit('meera', policy)]);
    release();
    await probe;

    expect(redis.hits).toBe(6); // 5 failures + 1 probe
  });

  it('resets the key in both stores, so a login during an outage is cleared too', async () => {
    await store.reset('asha', policy);

    expect(redis.resets).toBe(1);
    expect(fallback.calls.resets).toBe(1);
  });

  it('does not throw when Redis fails during a reset', async () => {
    redis.failing = true;

    await expect(store.reset('asha', policy)).resolves.toBeUndefined();
    expect(fallback.calls.resets).toBe(1);
  });
});

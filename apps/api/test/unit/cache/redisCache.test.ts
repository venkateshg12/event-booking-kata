import { beforeEach, describe, expect, it } from 'vitest';

import { createRedisCache, type CacheClient } from '../../../src/utils/cache/redisCache.js';
import {
  createCircuitBreaker,
  type BreakerState,
} from '../../../src/utils/resilience/circuitBreaker.js';

// A client standing in for Redis: it can be still connecting, or fail, and
// it counts the commands that reach it.
const fakeClient = () => {
  const store = new Map<string, string>();
  const fake = {
    status: 'ready' as string,
    failing: false,
    commands: 0,
    async get(key: string) {
      fake.commands += 1;
      if (fake.failing) throw new Error('Command timed out');
      return store.get(key) ?? null;
    },
    async set(key: string, value: string) {
      fake.commands += 1;
      if (fake.failing) throw new Error('Command timed out');
      store.set(key, value);
      return 'OK';
    },
    async incr(key: string) {
      fake.commands += 1;
      if (fake.failing) throw new Error('Command timed out');
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, String(next));
      return next;
    },
    store,
  };
  return fake;
};

let client: ReturnType<typeof fakeClient>;
let states: BreakerState[];
let cache: ReturnType<typeof createRedisCache>;
let loads: number;
const load = async () => {
  loads += 1;
  return { name: 'Rock Night' };
};

beforeEach(() => {
  client = fakeClient();
  states = [];
  loads = 0;
  cache = createRedisCache({
    redis: client as unknown as CacheClient,
    breaker: createCircuitBreaker({
      name: 'cache',
      onStateChange: (state) => states.push(state),
    }),
  });
});

describe('Redis cache: Redis failing is a miss, never an error', () => {
  it('runs the loader when Redis fails, and still answers', async () => {
    client.failing = true;

    await expect(cache.getOrSet('cache:v1:events:0:list:1', 60, load)).resolves.toEqual({
      name: 'Rock Night',
    });
    expect(loads).toBe(1);
  });

  it('answers even when the write fails', async () => {
    client.get = async () => null;
    client.failing = true;

    await expect(cache.getOrSet('cache:v1:events:0:list:1', 60, load)).resolves.toEqual({
      name: 'Rock Night',
    });
  });

  it('gives no key when the version cannot be read', async () => {
    client.failing = true;

    expect(await cache.key('events', 'list', '1')).toBeNull();
  });

  it('bumps without error when Redis fails (the entries then live out their TTL)', async () => {
    client.failing = true;

    await expect(cache.bump('events')).resolves.toBeUndefined();
  });

  it('treats an entry it cannot read back as a miss', async () => {
    client.store.set('cache:v1:events:0:list:1', '{not json');

    await expect(cache.getOrSet('cache:v1:events:0:list:1', 60, load)).resolves.toEqual({
      name: 'Rock Night',
    });
    expect(loads).toBe(1);
  });

  it('stops sending commands once the breaker opens, and keeps answering', async () => {
    client.failing = true;
    for (let n = 0; n < 5; n++) await cache.key('events', 'list', '1');
    expect(states).toEqual(['open']);
    const sent = client.commands;

    await cache.getOrSet('cache:v1:events:0:list:1', 60, load);
    await cache.key('events', 'list', '1');
    await cache.bump('events');

    expect(client.commands).toBe(sent);
    expect(loads).toBe(1);
  });
});

// backend/caching §5: a burst of requests at start-up must not open the breaker.
describe('Redis cache: while the client is still connecting', () => {
  beforeEach(() => {
    client.status = 'connecting';
  });

  it('sends no command, gives no key, and the loader answers', async () => {
    expect(await cache.key('events', 'list', '1')).toBeNull();
    await expect(cache.getOrSet('cache:v1:events:0:list:1', 60, load)).resolves.toEqual({
      name: 'Rock Night',
    });
    await cache.bump('events');

    expect(client.commands).toBe(0);
  });

  it('does not count as a breaker failure', async () => {
    for (let n = 0; n < 20; n++) await cache.getOrSet('cache:v1:events:0:list:1', 60, load);

    expect(states).toEqual([]);
    client.status = 'ready';
    await cache.getOrSet('cache:v1:events:0:list:1', 60, load);
    expect(client.commands).toBeGreaterThan(0);
  });
});

describe('Redis cache: versions', () => {
  it('starts a namespace at version 0 and counts up on each bump', async () => {
    expect(await cache.key('events', 'list', '1')).toBe('cache:v1:events:0:list:1');

    await cache.bump('events');
    await cache.bump('events');

    expect(await cache.key('events', 'list', '1')).toBe('cache:v1:events:2:list:1');
  });
});

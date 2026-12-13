import { once } from 'node:events';

import type { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createCacheRedis } from '../../src/config/redis.js';
import { createRedisCache } from '../../src/utils/cache/redisCache.js';
import { createCircuitBreaker } from '../../src/utils/resilience/circuitBreaker.js';
import { describeCache } from '../contracts/cache.contract.js';

// The real Redis from docker-compose (redis-test, in memory), database 0.
const url = process.env.TEST_REDIS_URL!;
let redis: Redis;

// The cache client never queues commands, so wait until it is connected.
const connected = async (url: string) => {
  const client = createCacheRedis(url);
  if (client.status !== 'ready') await once(client, 'ready');
  return client;
};

const cacheOn = (client: Redis) =>
  createRedisCache({ redis: client, breaker: createCircuitBreaker({ name: 'cache' }) });

beforeAll(async () => {
  redis = await connected(url);
});
beforeEach(async () => {
  await redis.flushdb();
});
afterAll(async () => {
  await redis.quit();
});

// Commands on one connection run in order, so once a PING is answered every
// write sent before it has landed.
describeCache('Redis cache', async () => ({
  cache: cacheOn(redis),
  settle: async () => void (await redis.ping()),
}));

describe('Redis cache: what is stored', () => {
  it('stores entries as JSON with the TTL ± 10 %', async () => {
    const cache = cacheOn(redis);
    const key = (await cache.key('events', 'list', '1'))!;

    await cache.getOrSet(key, 60, async () => ({ events: [], total: 0 }));
    await redis.ping();

    expect(JSON.parse((await redis.get(key))!)).toEqual({ events: [], total: 0 });
    const ttl = await redis.pttl(key);
    expect(ttl).toBeGreaterThan(53_000);
    expect(ttl).toBeLessThanOrEqual(66_000);
  });

  it('spreads the TTLs of entries written together', async () => {
    const cache = cacheOn(redis);

    for (let page = 1; page <= 20; page++) {
      const key = (await cache.key('events', 'list', String(page)))!;
      await cache.getOrSet(key, 300, async () => page);
    }
    await redis.ping();

    const ttls = await Promise.all(
      (await redis.keys('cache:v1:events:*')).map((k) => redis.ttl(k)),
    );
    expect(ttls).toHaveLength(20);
    expect(new Set(ttls).size).toBeGreaterThan(1);
    for (const ttl of ttls) {
      expect(ttl).toBeGreaterThanOrEqual(269);
      expect(ttl).toBeLessThanOrEqual(330);
    }
  });

  it('keeps the version in cache:v1:ver:events, with no TTL', async () => {
    await cacheOn(redis).bump('events');

    expect(await redis.get('cache:v1:ver:events')).toBe('1');
    expect(await redis.pttl('cache:v1:ver:events')).toBe(-1);
  });

  it('shares the version between clients, as between two API processes', async () => {
    const other = await connected(url);
    const before = await cacheOn(redis).key('events', 'list', '1');

    await cacheOn(other).bump('events');

    expect(await cacheOn(redis).key('events', 'list', '1')).not.toBe(before);
    await other.quit();
  });
});

describe('the cache Redis client', () => {
  it('never queues commands and gives up on one after 100 ms', () => {
    expect(redis.options.enableOfflineQueue).toBe(false);
    expect(redis.options.commandTimeout).toBe(100);
  });

  // Nothing listens on this port.
  it('answers from the loader at once when Redis cannot be reached', async () => {
    const unreachable = createCacheRedis('redis://localhost:6399');
    const cache = cacheOn(unreachable);
    const started = Date.now();

    expect(await cache.key('events', 'list', '1')).toBeNull();
    await expect(cache.getOrSet('cache:v1:events:0:list:1', 60, async () => 'db')).resolves.toBe(
      'db',
    );
    await expect(cache.bump('events')).resolves.toBeUndefined();

    expect(Date.now() - started).toBeLessThan(500);
    unreachable.disconnect();
  });
});

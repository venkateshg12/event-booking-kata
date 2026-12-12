import type { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createLimiterRedis } from '../../src/config/redis.js';
import { createRedisStore } from '../../src/utils/rateLimiter/redisStore.js';
import { describeRateLimitStore } from '../contracts/rateLimitStore.contract.js';

// The real Redis from docker-compose (redis-test, in memory), database 0.
const url = process.env.TEST_REDIS_URL!;
let redis: Redis;

beforeAll(() => {
  redis = createLimiterRedis(url);
});
beforeEach(async () => {
  await redis.flushdb();
});
afterAll(async () => {
  await redis.quit();
});

describeRateLimitStore('Redis store', async () => createRedisStore(redis));

describe('Redis store: keys', () => {
  it('names keys rl:{policy}:{window}:{key} and lets them expire after two windows', async () => {
    const store = createRedisStore(redis);
    const windowMs = 60_000;

    await store.hit('asha', { name: 'login', limit: 5, windowMs });

    const keys = await redis.keys('rl:*');
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^rl:login:\d+:asha$/);
    const ttl = await redis.pttl(keys[0]!);
    expect(ttl).toBeGreaterThan(windowMs);
    expect(ttl).toBeLessThanOrEqual(2 * windowMs);
  });

  it('works across two clients, as with two API processes', async () => {
    const other = createLimiterRedis(url);
    const policy = { name: 'shared', limit: 2, windowMs: 60_000 };

    await createRedisStore(redis).hit('asha', policy);
    await createRedisStore(other).hit('asha', policy);
    const third = await createRedisStore(redis).hit('asha', policy);

    expect(third.allowed).toBe(false);
    await other.quit();
  });
});

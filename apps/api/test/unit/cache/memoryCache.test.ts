import { describe, expect, it } from 'vitest';

import { createMemoryCache } from '../../../src/utils/cache/memoryCache.js';
import { describeCache } from '../../contracts/cache.contract.js';

describeCache('Memory cache', async () => ({
  cache: createMemoryCache(),
  settle: async () => {},
}));

// Time is the memory cache's own clock, so expiry is tested here; the Redis
// cache's expiry is tested against Redis (test/redis/redisCache.test.ts).
describe('Memory cache: expiry', () => {
  const setup = (random: () => number) => {
    let now = 0;
    const cache = createMemoryCache({ now: () => now, random });
    return {
      cache,
      advance: (seconds: number) => {
        now += seconds * 1000;
      },
    };
  };

  it('keeps an entry until its TTL, then loads again', async () => {
    const { cache, advance } = setup(() => 0.5); // no jitter: exactly 60 s
    const key = (await cache.key('events', 'list', '1'))!;
    let loads = 0;
    const load = async () => ++loads;

    await cache.getOrSet(key, 60, load);
    advance(59);
    await cache.getOrSet(key, 60, load);
    expect(loads).toBe(1);

    advance(2);
    await cache.getOrSet(key, 60, load);
    expect(loads).toBe(2);
  });

  it.each([
    ['shortest', () => 0, 54],
    ['longest', () => 0.999_999, 66],
  ])('adds ± 10 %% jitter to the TTL (%s: %i s for 60 s)', async (_case, random, seconds) => {
    const { cache, advance } = setup(random);
    const key = (await cache.key('events', 'list', '1'))!;
    let loads = 0;
    const load = async () => ++loads;

    await cache.getOrSet(key, 60, load);
    advance(seconds - 1);
    await cache.getOrSet(key, 60, load);
    expect(loads).toBe(1);

    advance(1.5);
    await cache.getOrSet(key, 60, load);
    expect(loads).toBe(2);
  });

  it('never expires the namespace version', async () => {
    const { cache, advance } = setup(() => 0.5);
    await cache.bump('events');
    const key = await cache.key('events', 'list', '1');

    advance(365 * 24 * 60 * 60);

    expect(await cache.key('events', 'list', '1')).toBe(key);
  });
});

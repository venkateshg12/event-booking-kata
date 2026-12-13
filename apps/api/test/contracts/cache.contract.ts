import { describe, expect, it } from 'vitest';

import type { Cache } from '../../src/utils/cache/types.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A loader that counts its calls.
const counted = <T>(value: T, delayMs = 0) => {
  const loader = {
    calls: 0,
    load: async () => {
      loader.calls += 1;
      if (delayMs) await sleep(delayMs);
      return value;
    },
  };
  return loader;
};

export type CacheHarness = {
  cache: Cache;
  // Resolves once every write already sent has landed. The cache does not
  // wait for its writes, so a test that expects a hit calls this first.
  settle: () => Promise<void>;
};

// What every cache must do, whatever holds the entries (backend/caching §5-6).
// The memory cache and the Redis cache both run it.
export function describeCache(name: string, makeHarness: () => Promise<CacheHarness>) {
  describe(`${name}: the cache contract`, () => {
    const keyFor = async (cache: Cache, ...parts: string[]) => {
      const key = await cache.key('events', ...parts);
      expect(key).not.toBeNull();
      return key!;
    };

    it('runs the loader on a miss and returns its value', async () => {
      const { cache } = await makeHarness();
      const loader = counted({ name: 'Rock Night' });

      const value = await cache.getOrSet(await keyFor(cache, 'list', '1'), 60, loader.load);

      expect(value).toEqual({ name: 'Rock Night' });
      expect(loader.calls).toBe(1);
    });

    it('returns the cached value on a hit, without the loader', async () => {
      const { cache, settle } = await makeHarness();
      const key = await keyFor(cache, 'list', '1');
      const loader = counted({ events: [{ id: 'a', startsAt: '2027-03-01T13:00:00.000Z' }] });

      await cache.getOrSet(key, 60, loader.load);
      await settle();
      const again = await cache.getOrSet(key, 60, loader.load);

      expect(again).toEqual({ events: [{ id: 'a', startsAt: '2027-03-01T13:00:00.000Z' }] });
      expect(loader.calls).toBe(1);
    });

    it('keeps keys apart', async () => {
      const { cache, settle } = await makeHarness();
      await cache.getOrSet(await keyFor(cache, 'list', '1'), 60, async () => 'page one');
      await settle();

      const two = await cache.getOrSet(
        await keyFor(cache, 'list', '2'),
        60,
        async () => 'page two',
      );

      expect(two).toBe('page two');
    });

    it('hands out copies: changing a returned value does not change the cache', async () => {
      const { cache, settle } = await makeHarness();
      const key = await keyFor(cache, 'one', 'a');
      const first = await cache.getOrSet(key, 60, async () => ({ name: 'Rock Night' }));
      await settle();

      first.name = 'Changed';
      const second = await cache.getOrSet(key, 60, async () => ({ name: 'unused' }));

      expect(second).toEqual({ name: 'Rock Night' });
    });

    it('runs one loader when many requests miss the same key at once', async () => {
      const { cache } = await makeHarness();
      const key = await keyFor(cache, 'list', '1');
      const loader = counted('one load', 50);

      const values = await Promise.all(
        Array.from({ length: 20 }, () => cache.getOrSet(key, 60, loader.load)),
      );

      expect(loader.calls).toBe(1);
      expect(values.every((value) => value === 'one load')).toBe(true);
    });

    it("gives every waiter the loader's error, then tries again on the next call", async () => {
      const { cache } = await makeHarness();
      const key = await keyFor(cache, 'list', '1');
      let calls = 0;
      const failing = async () => {
        calls += 1;
        await sleep(20);
        throw new Error('database down');
      };

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => cache.getOrSet(key, 60, failing)),
      );

      expect(calls).toBe(1);
      expect(results.every((result) => result.status === 'rejected')).toBe(true);
      await expect(cache.getOrSet(key, 60, async () => 'back')).resolves.toBe('back');
    });

    it("passes the loader's error through and caches nothing", async () => {
      const { cache, settle } = await makeHarness();
      const key = await keyFor(cache, 'one', 'a');
      const error = new Error('database down');

      await expect(cache.getOrSet(key, 60, () => Promise.reject(error))).rejects.toBe(error);
      await settle();

      await expect(cache.getOrSet(key, 60, async () => 'loaded')).resolves.toBe('loaded');
    });

    it('does not cache null, so a "not found" never hides a new event', async () => {
      const { cache, settle } = await makeHarness();
      const key = await keyFor(cache, 'one', 'a');
      await cache.getOrSet(key, 60, async () => null);
      await settle();

      const later = await cache.getOrSet(key, 60, async () => ({ id: 'a' }));

      expect(later).toEqual({ id: 'a' });
    });

    it('names keys cache:v1:{namespace}:{version}:{parts}', async () => {
      const { cache } = await makeHarness();

      const key = await cache.key('events', 'search', 'abc123', '2');

      expect(key).toMatch(/^cache:v1:events:\d+:search:abc123:2$/);
      expect(await cache.key('events', 'search', 'abc123', '2')).toBe(key);
    });

    it('moves every key to a new version on bump, so old entries are never read', async () => {
      const { cache, settle } = await makeHarness();
      const before = await keyFor(cache, 'list', '1');
      await cache.getOrSet(before, 60, async () => 'old');
      await settle();

      await cache.bump('events');
      const after = await keyFor(cache, 'list', '1');

      expect(after).not.toBe(before);
      expect(Number(after.split(':')[3])).toBe(Number(before.split(':')[3]) + 1);
      await expect(cache.getOrSet(after, 60, async () => 'new')).resolves.toBe('new');
    });
  });
}

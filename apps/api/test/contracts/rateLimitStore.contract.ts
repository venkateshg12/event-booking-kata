import { describe, expect, it } from 'vitest';

import type { Policy, RateLimitStore } from '../../src/utils/rateLimiter/types.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits until `fraction` of the way into the next window, by the wall clock.
// Windows start at whole multiples of windowMs (since 1970), in every store.
const waitUntilInWindow = async (windowMs: number, fraction: number) => {
  const now = Date.now();
  const nextStart = Math.floor(now / windowMs) * windowMs + windowMs;
  await sleep(nextStart + fraction * windowMs - now);
};

// What every rate limit store must do, whatever holds the counters
// (backend/rate-limiting §6). The memory store and the Redis store both run it, so
// switching between them (when Redis goes down) changes no answer. Real time
// only: Redis uses its own clock.
export function describeRateLimitStore(name: string, makeStore: () => Promise<RateLimitStore>) {
  const policy: Policy = { name: 'contract', limit: 3, windowMs: 60_000 };

  describe(`${name}: the rate limit store contract`, () => {
    it('allows `limit` hits, then refuses', async () => {
      const store = await makeStore();

      const results = [];
      for (let n = 0; n < 4; n++) results.push(await store.hit('asha', policy));

      expect(results.map((result) => result.allowed)).toEqual([true, true, true, false]);
      expect(results.every((result) => result.limit === 3)).toBe(true);
    });

    it('counts remaining down, never below 0', async () => {
      const store = await makeStore();

      const remaining = [];
      for (let n = 0; n < 5; n++) remaining.push((await store.hit('asha', policy)).remaining);

      expect(remaining).toEqual([2, 1, 0, 0, 0]);
    });

    it('keeps keys apart, and policies apart', async () => {
      const store = await makeStore();
      for (let n = 0; n < 3; n++) await store.hit('asha', policy);

      expect((await store.hit('asha', policy)).allowed).toBe(false);
      expect((await store.hit('ravi', policy)).allowed).toBe(true);
      expect((await store.hit('asha', { ...policy, name: 'other' })).allowed).toBe(true);
    });

    it('starts a key fresh after reset', async () => {
      const store = await makeStore();
      for (let n = 0; n < 4; n++) await store.hit('asha', policy);

      await store.reset('asha', policy);

      expect(await store.hit('asha', policy)).toMatchObject({ allowed: true, remaining: 2 });
    });

    it('gives a reset time in the future, at most two windows away', async () => {
      const store = await makeStore();
      const before = Date.now();

      const allowed = await store.hit('asha', policy);
      for (let n = 0; n < 3; n++) await store.hit('asha', policy);
      const refused = await store.hit('asha', policy);

      for (const { resetAt } of [allowed, refused]) {
        expect(resetAt.getTime()).toBeGreaterThan(before);
        expect(resetAt.getTime()).toBeLessThanOrEqual(before + 2 * policy.windowMs + 1000);
      }
    });

    it('allows exactly `limit` of many hits at the same moment', async () => {
      const store = await makeStore();
      const many: Policy = { name: 'burst', limit: 10, windowMs: 60_000 };

      const results = await Promise.all(Array.from({ length: 50 }, () => store.hit('asha', many)));

      expect(results.filter((result) => result.allowed)).toHaveLength(10);
    });

    // Refused hits are not added, so a client that keeps retrying while
    // blocked is let in on time. Half way into the next window, the last
    // window counts half: 2 allowed hits weigh 1 (one more is allowed); if
    // the 10 refused ones had counted too, they would weigh 6.
    it('does not count refused hits', async () => {
      const store = await makeStore();
      const short: Policy = { name: 'short', limit: 2, windowMs: 1000 };
      await waitUntilInWindow(short.windowMs, 0.05);

      for (let n = 0; n < 12; n++) await store.hit('asha', short);
      await waitUntilInWindow(short.windowMs, 0.5);

      expect((await store.hit('asha', short)).allowed).toBe(true);
    });
  });
}

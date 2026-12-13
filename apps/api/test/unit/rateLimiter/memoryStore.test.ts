import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryStore } from '../../../src/utils/rateLimiter/memoryStore.js';
import type { Policy } from '../../../src/utils/rateLimiter/types.js';
import { describeRateLimitStore } from '../../contracts/rateLimitStore.contract.js';

describeRateLimitStore('memory store', async () => createMemoryStore());

const MIN = 60_000;
// 5 per 15 minutes, like login (backend/rate-limiting §2).
const login: Policy = { name: 'login', limit: 5, windowMs: 15 * MIN };

// The sliding window counter (backend/rate-limiting §3), with a clock the tests move:
// count = current + previous × (time left in the current window ÷ window).
describe('memory store: the sliding window', () => {
  let now: number;
  let store: ReturnType<typeof createMemoryStore>;

  beforeEach(() => {
    now = 1_000 * login.windowMs; // the start of a window
    store = createMemoryStore({ now: () => now });
  });
  afterEach(() => store.stop());

  const hits = async (times: number, key = 'asha') => {
    const results = [];
    for (let n = 0; n < times; n++) results.push(await store.hit(key, login));
    return results;
  };

  it('works the example in the plan: 9 minutes in, 3 last window and 2 now → 3.2, so one more is allowed', async () => {
    await hits(3); // the previous window
    now += login.windowMs;
    await hits(2);
    now += 9 * MIN;

    const result = await store.hit('asha', login);

    expect(result.allowed).toBe(true); // 3.2 + 1 = 4.2 ≤ 5
    expect(result.remaining).toBe(0); // 5 - 4.2, rounded down
    expect((await store.hit('asha', login)).allowed).toBe(false); // 3 + 1.2 + 1 = 5.2
  });

  it('never allows twice the limit across a window edge', async () => {
    now += login.windowMs - 1; // the last moment of a window
    const before = await hits(5);
    now += 2; // just into the next one

    const after = await hits(5);

    expect(before.every((result) => result.allowed)).toBe(true);
    expect(after.filter((result) => result.allowed)).toHaveLength(0);
  });

  it('says when the next hit is sure to be allowed: 5 at the start → 18 minutes', async () => {
    await hits(5);

    const refused = await store.hit('asha', login);

    // Next window, the 5 weigh less over time: 5 × left/15 + 1 ≤ 5 once
    // 12 minutes are left, 3 minutes into it.
    expect(refused.allowed).toBe(false);
    expect(refused.resetAt.getTime()).toBe(now + 18 * MIN);
    now += 18 * MIN - 1;
    expect((await store.hit('asha', login)).allowed).toBe(false);
    now += 1;
    expect((await store.hit('asha', login)).allowed).toBe(true);
  });

  it('gives the end of the window as the reset time while hits are allowed', async () => {
    now += 4 * MIN;

    const result = await store.hit('asha', login);

    expect(result.resetAt.getTime()).toBe(1_000 * login.windowMs + login.windowMs);
  });

  it('forgets a key after two windows', async () => {
    await hits(5);
    now += 2 * login.windowMs;

    expect(await store.hit('asha', login)).toMatchObject({ allowed: true, remaining: 4 });
  });

  it('does not add refused hits, so a blocked client is let in on time', async () => {
    await hits(5);
    await hits(100); // all refused
    now += 18 * MIN;

    expect((await store.hit('asha', login)).allowed).toBe(true);
  });
});

describe('memory store: memory use', () => {
  it('holds at most maxKeys keys, dropping the oldest first', async () => {
    const store = createMemoryStore({ maxKeys: 2 });
    const one: Policy = { name: 'one', limit: 1, windowMs: MIN };
    await store.hit('a', one); // a is now used up
    await store.hit('b', one);

    await store.hit('c', one); // a goes

    expect(store.size()).toBe(2);
    expect((await store.hit('a', one)).allowed).toBe(true); // a was forgotten
    expect((await store.hit('c', one)).allowed).toBe(false); // c was kept
    store.stop();
  });

  describe('the sweep', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('removes keys older than two windows, every minute', async () => {
      const store = createMemoryStore();
      await store.hit('asha', { name: 'short', limit: 5, windowMs: 1000 });
      await store.hit('ravi', login);

      vi.advanceTimersByTime(MIN);

      expect(store.size()).toBe(1); // asha's short window is long gone; ravi's is not
      store.stop();
    });
  });
});

import { describe, expect, it } from 'vitest';

import { noCache } from '../../../src/utils/cache/noCache.js';

// Used when REDIS_CACHE_URL is unset: every read goes to the database.
describe('No cache', () => {
  it('gives no key, so callers skip the cache', async () => {
    expect(await noCache.key('events', 'list', '1')).toBeNull();
  });

  it('runs the loader every time', async () => {
    let loads = 0;
    const load = async () => ++loads;

    await noCache.getOrSet('any', 60, load);
    await noCache.getOrSet('any', 60, load);

    expect(loads).toBe(2);
  });

  it('bumps without error', async () => {
    await expect(noCache.bump('events')).resolves.toBeUndefined();
  });
});

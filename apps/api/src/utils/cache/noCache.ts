import type { Cache } from './types.js';

// When REDIS_CACHE_URL is unset: no key, so every read goes to the database.
export const noCache: Cache = {
  getOrSet: (_key, _ttlSeconds, load) => load(),
  key: async () => null,
  bump: async () => {},
};

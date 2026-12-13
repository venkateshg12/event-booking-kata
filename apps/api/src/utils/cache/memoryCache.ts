import { entryKey, withJitter } from './keys.js';
import { createSingleFlight } from './singleFlight.js';
import type { Cache, CacheNamespace } from './types.js';

type Options = { now?: () => number; random?: () => number };

// For tests: the same answers as the Redis cache, in one process. Entries are
// kept as JSON, like in Redis, so a caller can't change what is cached.
export function createMemoryCache({ now = Date.now, random = Math.random }: Options = {}): Cache {
  const entries = new Map<string, { json: string; expiresAt: number }>();
  const versions = new Map<CacheNamespace, number>();
  const flight = createSingleFlight();

  return {
    async getOrSet<T>(key: string, ttlSeconds: number, load: () => Promise<T>) {
      const entry = entries.get(key);
      if (entry && now() < entry.expiresAt) return JSON.parse(entry.json) as T;

      return flight(key, async () => {
        const value = await load();
        if (value !== null) {
          const ttlMs = withJitter(ttlSeconds, random) * 1000;
          entries.set(key, { json: JSON.stringify(value), expiresAt: now() + ttlMs });
        }
        return value;
      });
    },

    async key(namespace, ...parts) {
      return entryKey(namespace, versions.get(namespace) ?? 0, ...parts);
    },

    async bump(namespace) {
      versions.set(namespace, (versions.get(namespace) ?? 0) + 1);
    },
  };
}

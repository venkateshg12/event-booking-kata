import type { Redis } from 'ioredis';

import type { CircuitBreaker } from '../resilience/circuitBreaker.js';
import { entryKey, versionKey, withJitter } from './keys.js';
import { createSingleFlight } from './singleFlight.js';
import type { Cache } from './types.js';

export type CacheClient = Pick<Redis, 'status' | 'get' | 'set' | 'incr'>;

type Options = {
  redis: CacheClient;
  breaker: CircuitBreaker;
  random?: () => number;
};

// The real cache (backend/caching §5). Redis failing, slow (the client gives up
// after 100 ms) or behind an open breaker is a miss, never an error.
export function createRedisCache({ redis, breaker, random = Math.random }: Options): Cache {
  const flight = createSingleFlight();

  // While the client is still connecting, a command would fail at once:
  // that is a miss, and not a failure for the breaker, so a burst of
  // requests at start-up doesn't open it.
  const call = <T, F>(command: () => Promise<T>, fallback: F): Promise<T | F> =>
    redis.status === 'ready'
      ? breaker.run<T | F>(command, () => fallback)
      : Promise.resolve(fallback);

  const read = async <T>(key: string): Promise<T | undefined> => {
    const raw = await call(() => redis.get(key), null);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined; // unreadable: load it again
    }
  };

  return {
    async getOrSet<T>(key: string, ttlSeconds: number, load: () => Promise<T>) {
      const cached = await read<T>(key);
      if (cached !== undefined) return cached;

      return flight(key, async () => {
        const value = await load();
        // Not awaited: the response doesn't wait for Redis.
        if (value !== null) {
          void call(
            () => redis.set(key, JSON.stringify(value), 'EX', withJitter(ttlSeconds, random)),
            undefined,
          );
        }
        return value;
      });
    },

    async key(namespace, ...parts) {
      const version = await call(() => redis.get(versionKey(namespace)), undefined);
      if (version === undefined) return null; // unreadable: skip the cache
      return entryKey(namespace, Number(version ?? 0), ...parts);
    },

    // If this is lost, old entries live out their TTL (backend/caching §3).
    async bump(namespace) {
      await call(() => redis.incr(versionKey(namespace)), undefined);
    },
  };
}

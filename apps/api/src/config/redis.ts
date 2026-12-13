import { Redis } from 'ioredis';

// One function per use, each with the options that use needs (backend/overview).

// For rate limit counters. Commands wait for the first connection, so the
// first requests after start-up don't all miss Redis; after that (connected,
// or the first attempt failed) a command fails at once while Redis is down,
// instead of waiting in a queue, and the limiter counts in memory. A command
// that gets no answer in 100 ms fails too.
export function createLimiterRedis(url: string): Redis {
  const redis = new Redis(url, {
    enableOfflineQueue: true,
    maxRetriesPerRequest: 1,
    commandTimeout: 100,
    // Keep trying to reconnect, at most every 2 s.
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  const failFast = () => {
    redis.options.enableOfflineQueue = false;
  };

  // The circuit breaker reports outages; the client's own errors are noted
  // once per outage, not once per reconnect attempt.
  let down = false;
  redis.on('error', (error: Error) => {
    failFast();
    if (down) return;
    down = true;
    console.warn(`rate limiter: Redis connection error (${error.message})`);
  });
  redis.on('ready', () => {
    failFast();
    down = false;
  });
  return redis;
}

// For the cache (backend/caching §5). A cache answer that is late is worth
// nothing, so commands never wait for a connection: while the client is
// connecting or Redis is down, a command fails at once and the read is a
// miss. A command that gets no answer in 100 ms fails too.
export function createCacheRedis(url: string): Redis {
  const redis = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 100,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });

  let down = false;
  redis.on('error', (error: Error) => {
    if (down) return;
    down = true;
    console.warn(`cache: Redis connection error (${error.message})`);
  });
  redis.on('ready', () => {
    down = false;
  });
  return redis;
}

// For the job queues (backend/background-jobs §6). BullMQ needs two kinds:
//   producer  adds jobs (the relay). Fails at once while Redis is down, so
//             the relay backs off and the rows wait in the outbox.
//   worker    takes jobs. Waits for Redis however long it is down, as
//             BullMQ requires (maxRetriesPerRequest: null).
export function createQueueRedis(url: string, role: 'producer' | 'worker'): Redis {
  const redis = new Redis(
    url,
    role === 'producer'
      ? { enableOfflineQueue: false, maxRetriesPerRequest: 1 }
      : { maxRetriesPerRequest: null },
  );

  let down = false;
  redis.on('error', (error: Error) => {
    if (down) return;
    down = true;
    console.warn(`job queue (${role}): Redis connection error (${error.message})`);
  });
  redis.on('ready', () => {
    down = false;
  });
  return redis;
}

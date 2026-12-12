import type { Redis } from 'ioredis';

import { toResult } from './slidingWindow.js';
import type { Policy, RateLimitStore } from './types.js';

// One script reads both counters, decides and counts, so two requests at the
// same moment can't both take the last place (a script runs on its own in
// Redis). It uses Redis's clock, so every API process agrees on the window.
// Keys: rl:{policy}:{window}:{key}, kept for two windows; nothing to clean.
//
// ARGV: prefix ("rl:login:"), key, windowMs, limit
// Returns: allowed (1/0), current, previous, now (ms)
const HIT = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local windowMs = tonumber(ARGV[3])
local limit = tonumber(ARGV[4])
local window = math.floor(now / windowMs)
local currentKey = ARGV[1] .. window .. ':' .. ARGV[2]
local previousKey = ARGV[1] .. (window - 1) .. ':' .. ARGV[2]
local current = tonumber(redis.call('GET', currentKey) or '0')
local previous = tonumber(redis.call('GET', previousKey) or '0')
local left = (window + 1) * windowMs - now
local count = current + previous * left / windowMs
local allowed = 0
if count + 1 <= limit then
  current = redis.call('INCR', currentKey)
  redis.call('PEXPIRE', currentKey, 2 * windowMs)
  allowed = 1
end
return { allowed, current, previous, now }
`;

// ARGV: prefix, key, windowMs. Deletes this window's and the last one's counts.
const RESET = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window = math.floor(now / tonumber(ARGV[3]))
redis.call('DEL', ARGV[1] .. window .. ':' .. ARGV[2], ARGV[1] .. (window - 1) .. ':' .. ARGV[2])
return 1
`;

type LimiterCommands = {
  rateLimitHit(
    prefix: string,
    key: string,
    windowMs: number,
    limit: number,
  ): Promise<[number, number, number, number]>;
  rateLimitReset(prefix: string, key: string, windowMs: number): Promise<number>;
};

// The scripts are registered once per client; ioredis then sends them by
// hash (EVALSHA) and loads them again if Redis has forgotten them.
const withCommands = (redis: Redis) => {
  if (!('rateLimitHit' in redis)) {
    redis.defineCommand('rateLimitHit', { numberOfKeys: 0, lua: HIT });
    redis.defineCommand('rateLimitReset', { numberOfKeys: 0, lua: RESET });
  }
  return redis as Redis & LimiterCommands;
};

export function createRedisStore(client: Redis): RateLimitStore {
  const redis = withCommands(client);
  const prefix = (policy: Policy) => `rl:${policy.name}:`;

  return {
    async hit(key, policy) {
      const [allowed, current, previous, now] = await redis.rateLimitHit(
        prefix(policy),
        key,
        policy.windowMs,
        policy.limit,
      );
      return toResult(policy, now, allowed === 1, current, previous);
    },

    async reset(key, policy) {
      await redis.rateLimitReset(prefix(policy), key, policy.windowMs);
    },
  };
}

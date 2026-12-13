import type { LimitResult, Policy } from './types.js';

// The sliding window counter (backend/rate-limiting §3), shared by the memory store and
// the Redis store so both give the same answers. Windows start at whole
// multiples of windowMs, so every process (and Redis) agrees on them.
//
//   count = current + previous × (time left in the current window ÷ window)

export const windowOf = (now: number, windowMs: number) => Math.floor(now / windowMs);

// The weighted count at `now`, before the request being decided.
export function countAt(now: number, windowMs: number, current: number, previous: number) {
  const windowStart = windowOf(now, windowMs) * windowMs;
  const left = windowStart + windowMs - now;
  return current + (previous * left) / windowMs;
}

export const isAllowed = (count: number, limit: number) => count + 1 <= limit;

// `current` and `previous` are the counts after the decision (a refused
// request was not added).
export function toResult(
  policy: Policy,
  now: number,
  allowed: boolean,
  current: number,
  previous: number,
): LimitResult {
  const { limit, windowMs } = policy;
  const windowStart = windowOf(now, windowMs) * windowMs;
  const windowEnd = windowStart + windowMs;
  const count = countAt(now, windowMs, current, previous);
  const remaining = Math.max(0, Math.floor(limit - count));

  return {
    allowed,
    limit,
    remaining,
    resetAt: new Date(allowed ? windowEnd : nextAllowedAt(policy, now, current, previous)),
  };
}

// The first moment one more request fits, if no other arrives meanwhile.
function nextAllowedAt(policy: Policy, now: number, current: number, previous: number) {
  const { limit, windowMs } = policy;
  const windowEnd = (windowOf(now, windowMs) + 1) * windowMs;

  // Still in this window: the previous window's weight shrinks as time goes.
  // Need current + previous × left / window + 1 ≤ limit.
  if (current + 1 <= limit && previous > 0) {
    const left = ((limit - 1 - current) * windowMs) / previous;
    return Math.max(now, Math.ceil(windowEnd - left));
  }
  // In the next window this window's count is "previous": need
  // current × left / window + 1 ≤ limit.
  if (current === 0) return windowEnd;
  const left = ((limit - 1) * windowMs) / current;
  return Math.ceil(windowEnd + windowMs - left);
}

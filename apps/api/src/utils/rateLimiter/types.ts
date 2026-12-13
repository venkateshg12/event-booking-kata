// backend/rate-limiting §4. The middleware knows only RateLimitStore; the memory, Redis
// and resilient stores all implement it.

export type Policy = { name: string; limit: number; windowMs: number };

export type LimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number; // never below 0
  // When refused: the moment the next request is sure to be allowed.
  // When allowed: the end of the current window.
  resetAt: Date;
};

export interface RateLimitStore {
  /** Counts one request for `key` if it is allowed; a refused one is not counted. */
  hit(key: string, policy: Policy): Promise<LimitResult>;
  /** Forgets `key` for this policy (a successful login clears `login`). */
  reset(key: string, policy: Policy): Promise<void>;
}

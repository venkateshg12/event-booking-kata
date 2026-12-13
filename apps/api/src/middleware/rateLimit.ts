import { createHash } from 'node:crypto';

import type { Request, RequestHandler, Response } from 'express';

import { TOO_MANY_REQUESTS } from '../constants/http.js';
import { fail } from '../utils/api/apiEnvelope.js';
import { clientIp } from '../utils/rateLimiter/clientIp.js';
import type { LimitResult, Policy, RateLimitStore } from '../utils/rateLimiter/types.js';

export const RATE_LIMITED = 'RATE_LIMITED';

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

// "Try again in 30 seconds." under a minute, else whole minutes, rounded up.
export const retryMessage = (seconds: number) =>
  `Too many attempts. Try again in ${
    seconds < 60 ? plural(seconds, 'second') : plural(Math.ceil(seconds / 60), 'minute')
  }.`;

// Whole seconds until `at`, at least 1.
const secondsUntil = (at: Date) => Math.max(1, Math.ceil((at.getTime() - Date.now()) / 1000));

// A request can pass several limits (api, then the route's own). The
// RateLimit headers describe the one closest to its end: the fewest left.
const LAST = 'rateLimitShown';
const showHeaders = (res: Response, result: LimitResult) => {
  const shown = res.locals[LAST] as LimitResult | undefined;
  const closer =
    !shown ||
    result.remaining < shown.remaining ||
    (result.remaining === shown.remaining && result.limit < shown.limit);
  if (!closer) return;
  res.locals[LAST] = result;
  res.setHeader('RateLimit-Limit', String(result.limit));
  res.setHeader('RateLimit-Remaining', String(result.remaining));
  res.setHeader('RateLimit-Reset', String(secondsUntil(result.resetAt)));
};

// Run by the route after it succeeded: a successful login clears `login`.
const CLEAR = 'rateLimitClearOnSuccess';
export async function clearOnSuccess(res: Response) {
  const clears = (res.locals[CLEAR] ?? []) as Array<() => Promise<void>>;
  await Promise.all(clears.map((clear) => clear()));
}

export type KeyFrom = (req: Request) => string | undefined;

type Options = {
  // Replies instead of a 429 (email-send: a 429 would tell which email was
  // tried before, so the route's usual reply is sent, and nothing else done).
  whenLimited?: RequestHandler;
  // The route may call clearOnSuccess(res) to forget this key.
  clearable?: boolean;
};

// rateLimit(policy, keyFrom): limits a route (backend/rate-limiting §4). Runs before
// validation, so invalid requests count too. Without a key from keyFrom (no
// email, say), the client's IP is the key.
export const createRateLimit =
  (store: RateLimitStore) =>
  (policy: Policy, keyFrom?: KeyFrom, options: Options = {}): RequestHandler =>
  async (req, res, next) => {
    const key = keyFrom?.(req) ?? clientIp(req.ip);
    const result = await store.hit(key, policy);

    if (options.clearable) {
      res.locals[CLEAR] = [...((res.locals[CLEAR] ?? []) as []), () => store.reset(key, policy)];
    }

    if (result.allowed) {
      showHeaders(res, result);
      next();
      return;
    }

    res.locals[LAST] = undefined; // the limit that refused is the one shown
    showHeaders(res, result);
    if (options.whenLimited) {
      await options.whenLimited(req, res, next);
      return;
    }
    const seconds = secondsUntil(result.resetAt);
    res.setHeader('Retry-After', String(seconds));
    res.setHeader('RateLimit-Reset', String(seconds));
    res
      .status(TOO_MANY_REQUESTS)
      .json(fail({ message: retryMessage(seconds), code: RATE_LIMITED }));
  };

// Emails are trimmed and lowercased like the schemas do, then hashed, so the
// store never holds an address (backend/rate-limiting §2).
export const emailKey = (req: Request) => {
  const email: unknown = req.body?.email;
  if (typeof email !== 'string' || !email.trim()) return undefined;
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
};

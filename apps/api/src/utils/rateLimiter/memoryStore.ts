import { countAt, isAllowed, toResult, windowOf } from './slidingWindow.js';
import type { Policy, RateLimitStore } from './types.js';

type Entry = { window: number; current: number; previous: number };

type Options = {
  now?: () => number;
  // An attacker sending random keys can't use up the server's memory: when
  // full, the oldest keys are dropped first.
  maxKeys?: number;
  sweepEveryMs?: number;
};

// The same algorithm in a Map, for one process (backend/rate-limiting §4). Used alone
// when there is no Redis, and as the fallback while Redis is down.
export function createMemoryStore({
  now = Date.now,
  maxKeys = 10_000,
  sweepEveryMs = 60_000,
}: Options = {}) {
  // Map keeps insertion order: the first entry is the oldest.
  const entries = new Map<string, Entry & { windowMs: number }>();
  const id = (key: string, policy: Policy) => `${policy.name}:${key}`;

  // The entry moved to the current window: counts from two or more windows
  // ago are gone, the last window's become "previous".
  const read = (key: string, policy: Policy, at: number): Entry => {
    const window = windowOf(at, policy.windowMs);
    const entry = entries.get(id(key, policy));
    if (!entry || entry.window < window - 1) return { window, current: 0, previous: 0 };
    if (entry.window === window - 1) return { window, current: 0, previous: entry.current };
    return { ...entry };
  };

  const write = (key: string, policy: Policy, entry: Entry) => {
    const name = id(key, policy);
    entries.delete(name); // re-inserted last: now the newest
    entries.set(name, { ...entry, windowMs: policy.windowMs });
    while (entries.size > maxKeys) entries.delete(entries.keys().next().value!);
  };

  // Drops entries whose counts can no longer matter (two windows old).
  const sweep = () => {
    const at = now();
    for (const [name, entry] of entries) {
      if (entry.window < windowOf(at, entry.windowMs) - 1) entries.delete(name);
    }
  };
  const timer = setInterval(sweep, sweepEveryMs);
  timer.unref(); // never keeps the process alive

  return {
    async hit(key: string, policy: Policy) {
      const at = now();
      const entry = read(key, policy, at);
      const allowed = isAllowed(
        countAt(at, policy.windowMs, entry.current, entry.previous),
        policy.limit,
      );
      if (allowed) {
        entry.current += 1;
        write(key, policy, entry);
      }
      return toResult(policy, at, allowed, entry.current, entry.previous);
    },

    async reset(key: string, policy: Policy) {
      entries.delete(id(key, policy));
    },

    size: () => entries.size,
    stop: () => clearInterval(timer),
  } satisfies RateLimitStore & Record<string, unknown>;
}

export type MemoryStore = ReturnType<typeof createMemoryStore>;

// Stops a dead or hanging dependency (Redis) from adding its failure to
// every request (backend/rate-limiting §4). Written once; the rate limiter and the
// cache both use it.
//
//   closed    every call goes to the operation; 5 failures in a row → open
//   open      no call goes to it; the fallback answers; after 30 s → half-open
//   half-open one call (the probe) tries it, the rest get the fallback;
//             closed if the probe works, open again if not

export type BreakerState = 'closed' | 'open' | 'half-open';

type Options = {
  name: string; // for the log line
  failureThreshold?: number;
  openMs?: number;
  now?: () => number;
  // Called once per change. By default, one log line per change.
  onStateChange?: (state: BreakerState) => void;
};

export function createCircuitBreaker({
  name,
  failureThreshold = 5,
  openMs = 30_000,
  now = Date.now,
  onStateChange = (state) => console.warn(`${name}: Redis circuit ${state}`),
}: Options) {
  let failures = 0;
  let openedAt: number | undefined; // set while open or half-open
  let probing = false;
  let reported: BreakerState = 'closed';

  const state = (): BreakerState => {
    if (openedAt === undefined) return 'closed';
    return now() - openedAt >= openMs ? 'half-open' : 'open';
  };

  const report = (next: BreakerState) => {
    if (next === reported) return;
    reported = next;
    onStateChange(next);
  };

  const open = () => {
    openedAt = now();
    report('open');
  };

  return {
    state,

    // The operation's answer, or the fallback's when it fails or may not be
    // called. Never throws because of the operation.
    async run<T>(operation: () => Promise<T>, fallback: () => Promise<T> | T): Promise<T> {
      const current = state();
      if (current === 'open') return fallback();
      if (current === 'half-open') {
        report('half-open');
        if (probing) return fallback();
        probing = true;
      }
      const isProbe = current === 'half-open';

      try {
        const result = await operation();
        failures = 0;
        openedAt = undefined;
        report('closed');
        return result;
      } catch {
        if (isProbe) {
          open();
        } else {
          failures += 1;
          if (failures >= failureThreshold) {
            failures = 0;
            open();
          }
        }
        return fallback();
      } finally {
        if (isProbe) probing = false;
      }
    },
  };
}

export type CircuitBreaker = ReturnType<typeof createCircuitBreaker>;

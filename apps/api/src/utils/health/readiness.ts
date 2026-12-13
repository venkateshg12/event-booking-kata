// /api/health/ready (backend/background-jobs J7): what each dependency is doing.
export const READY_TIMEOUT_MS = 1_000;

export const DEPENDENCIES = ['database', 'redis', 'cache', 'queue'] as const;
type Dependency = (typeof DEPENDENCIES)[number];

// A check resolves when the dependency answers. null: not configured.
export type Check = () => Promise<unknown>;
export type ReadinessChecks = Record<Dependency, Check | null>;

export type Readiness = {
  status: 'ok' | 'degraded' | 'down';
  checks: Record<Dependency, 'up' | 'down' | 'off'>;
};

const answers = async (check: Check) => {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), READY_TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

// Only the database is required: the rate limiter, the cache and the queue
// each have a fallback, so one of them down is "degraded", not down. A host
// that restarts on a failed check would otherwise restart a working API
// every time Redis blinks.
export async function readiness(checks: ReadinessChecks): Promise<Readiness> {
  const results = await Promise.all(
    DEPENDENCIES.map(async (name) => {
      const check = checks[name];
      if (!check) return [name, 'off'] as const;
      return [name, (await answers(check)) ? 'up' : 'down'] as const;
    }),
  );
  const states = Object.fromEntries(results) as Readiness['checks'];
  const status =
    states.database === 'down'
      ? 'down'
      : Object.values(states).includes('down')
        ? 'degraded'
        : 'ok';
  return { status, checks: states };
}

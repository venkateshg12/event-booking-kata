// The nightly cleanup (backend/background-jobs J6): at 03:00 UTC, and once when the jobs
// start, because a free host can be asleep at 03:00.
export const CLEANUP_SCHEDULE = { pattern: '0 3 * * *', tz: 'UTC' } as const;
export const CLEANUP_SCHEDULER_ID = 'maintenance.cleanup';

const DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_HOUR_UTC = 3;

// Without Redis there is no BullMQ scheduler: a timer waits this long.
export function msUntilNextCleanup(now: Date) {
  const next = new Date(now);
  next.setUTCHours(CLEANUP_HOUR_UTC, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setTime(next.getTime() + DAY_MS);
  return next.getTime() - now.getTime();
}

// One id per UTC day: when several processes start, BullMQ runs it once.
export const startupCleanupJobId = (now: Date) =>
  `maintenance-cleanup_startup_${now.toISOString().slice(0, 10)}`;

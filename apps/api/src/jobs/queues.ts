import type { JobName } from './payloads.js';

// backend/background-jobs §4. One queue decides who to email, another delivers one
// email, so a slow Gmail never holds up the decisions; the third cleans up.
export const QUEUES = {
  notifications: {
    jobs: ['booking.confirmed', 'booking.cancelled', 'event.cancelled'],
    concurrency: 5,
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
  },
  email: {
    // The auth emails are deliveries too, under the same Gmail limit.
    jobs: ['email.send', 'auth.activation', 'auth.reset'],
    concurrency: 2,
    // Gmail has quotas.
    limiter: { max: 2, duration: 1_000 },
    attempts: 6,
    backoff: { type: 'exponential', delay: 30_000 },
  },
  // A scheduled job, never in the way of email.
  maintenance: {
    jobs: ['maintenance.cleanup'],
    concurrency: 1,
    attempts: 3,
    backoff: { type: 'fixed', delay: 60_000 },
  },
} as const satisfies Record<
  string,
  {
    jobs: readonly JobName[];
    concurrency: number;
    limiter?: { max: number; duration: number };
    attempts: number;
    backoff: { type: 'exponential' | 'fixed'; delay: number };
  }
>;

export type QueueName = keyof typeof QUEUES;
export const QUEUE_NAMES = Object.keys(QUEUES) as QueueName[];

// Long enough to look at them on the dashboard, and longer than any relay
// retry, so a repeated job id is still recognised.
export const KEEP_COMPLETED_SECONDS = 24 * 60 * 60;
export const KEEP_FAILED_SECONDS = 7 * 24 * 60 * 60;

export function queueFor(name: JobName): QueueName {
  const queue = QUEUE_NAMES.find((candidate) =>
    (QUEUES[candidate].jobs as readonly JobName[]).includes(name),
  );
  if (!queue) throw new Error(`No queue for the job ${name}`);
  return queue;
}

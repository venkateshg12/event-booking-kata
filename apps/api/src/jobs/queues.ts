import type { JobName } from './payloads.js';

// platform/03 §4. One queue decides who to email, the other delivers one
// email, so a slow Gmail never holds up the decisions.
export const QUEUES = {
  notifications: {
    jobs: ['booking.confirmed', 'booking.cancelled', 'event.cancelled'],
    concurrency: 5,
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
  },
  email: {
    jobs: ['email.send'],
    concurrency: 2,
    // Gmail has quotas.
    limiter: { max: 2, duration: 1_000 },
    attempts: 6,
    backoff: { type: 'exponential', delay: 30_000 },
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

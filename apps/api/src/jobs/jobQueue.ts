import { Queue } from 'bullmq';

import { createQueueRedis } from '../config/redis.js';
import { PermanentJobError } from './errors.js';
import type { JobName, JobPayloads } from './payloads.js';
import type { Processors } from './processors/index.js';
import { CLEANUP_SCHEDULE, CLEANUP_SCHEDULER_ID, startupCleanupJobId } from './schedule.js';
import {
  KEEP_COMPLETED_SECONDS,
  KEEP_FAILED_SECONDS,
  QUEUE_NAMES,
  QUEUES,
  queueFor,
  type QueueName,
} from './queues.js';

export interface JobQueue {
  /** Adds a job; a job id the queue already has is ignored. */
  add<N extends JobName>(name: N, payload: JobPayloads[N], opts: { jobId: string }): Promise<void>;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Without REDIS_URL (backend/background-jobs §6): the job runs here and now. A temporary
// failure goes back to the caller (the relay tries the outbox row again);
// a permanent one is logged and dropped, as BullMQ would move it to failed.
export function createInlineJobQueue(
  processors: () => Processors,
  log: (line: string) => void = console.error,
): JobQueue {
  return {
    async add(name, payload, { jobId }) {
      const process = processors()[name];
      try {
        if (!process) throw new PermanentJobError(`No processor for ${name}`);
        await process(payload, { id: jobId });
      } catch (error) {
        if (!(error instanceof PermanentJobError)) throw error;
        log(`job ${jobId} (${name}) failed for good: ${error.message}`);
      }
    },
  };
}

// For jobs a request adds without Redis, where the job runs in this process:
// the request must not wait for it. Waiting for Gmail would make the reply
// slow, and a slower forgot-password reply would tell that the account
// exists. The job starts, the add returns at once, a failure is logged.
export function inBackground(
  queue: JobQueue,
  log: (line: string) => void = console.error,
): JobQueue {
  return {
    async add(name, payload, opts) {
      queue
        .add(name, payload, opts)
        .catch((error: unknown) => log(`job ${opts.jobId} (${name}) failed: ${message(error)}`));
    },
  };
}

const ADD_TIMEOUT_MS = 5_000;

type BullOptions = {
  redisUrl: string;
  prefix?: string;
  // Tests wait milliseconds between attempts instead of seconds.
  backoffDelayMs?: number;
};

// The real queues, in Redis. Adding fails at once while Redis is down, so the
// relay backs off and the rows wait in the outbox.
export type BullJobQueue = ReturnType<typeof createBullJobQueue>;

export function createBullJobQueue({ redisUrl, prefix = 'bull', backoffDelayMs }: BullOptions) {
  const connection = createQueueRedis(redisUrl, 'producer');
  const queues = Object.fromEntries(
    QUEUE_NAMES.map((name) => {
      const { attempts, backoff } = QUEUES[name];
      return [
        name,
        new Queue(name, {
          connection,
          prefix,
          defaultJobOptions: {
            attempts,
            backoff: { type: backoff.type, delay: backoffDelayMs ?? backoff.delay },
            removeOnComplete: { age: KEEP_COMPLETED_SECONDS },
            removeOnFail: { age: KEEP_FAILED_SECONDS },
          },
        }),
      ];
    }),
  ) as Record<QueueName, Queue>;
  // A queue with no 'error' listener prints every connection error with its
  // stack, again on each reconnect. The connection reports an outage once.
  for (const queue of Object.values(queues)) queue.on('error', () => {});

  // BullMQ waits for a connection however long Redis is down; the relay
  // must not, or it would hang instead of backing off. So: wait for the
  // first connection, fail at once while the connection is failing, and
  // never wait longer than ADD_TIMEOUT_MS.
  let failing = false;
  connection.on('error', () => {
    failing = true;
  });
  connection.on('ready', () => {
    failing = false;
  });

  const withinTime = <T>(work: Promise<T>) =>
    Promise.race([
      work,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis did not answer in time')), ADD_TIMEOUT_MS).unref(),
      ),
    ]);

  const connected = () => {
    if (connection.status === 'ready') return Promise.resolve();
    if (failing) return Promise.reject(new Error('Redis is not connected'));
    return withinTime(
      new Promise<void>((resolve, reject) => {
        connection.once('ready', () => resolve());
        connection.once('error', reject);
      }),
    );
  };

  return {
    async add<N extends JobName>(name: N, payload: JobPayloads[N], { jobId }: { jobId: string }) {
      try {
        await connected();
        await withinTime(queues[queueFor(name)].add(name, payload, { jobId }));
      } catch (error) {
        throw new Error(`Could not add ${name} to the queue: ${message(error)}`, { cause: error });
      }
    },

    // For the dashboard.
    queues: Object.values(queues),

    // For readiness: Redis answers, or this rejects.
    async ping() {
      await connected();
      await withinTime(connection.ping());
    },

    // Set up once however many processes start: upserting the same
    // scheduler id replaces it. The startup run has one id per day, so
    // BullMQ ignores the copies other processes add.
    async scheduleCleanup(now: Date) {
      await connected();
      const maintenance = queues.maintenance;
      await withinTime(
        maintenance.upsertJobScheduler(CLEANUP_SCHEDULER_ID, CLEANUP_SCHEDULE, {
          name: 'maintenance.cleanup',
          data: {},
        }),
      );
      await withinTime(
        maintenance.add('maintenance.cleanup', {}, { jobId: startupCleanupJobId(now) }),
      );
    },

    // A queue that never connected doesn't wait for Redis to close.
    async close() {
      const queuesClosed = Promise.allSettled(Object.values(queues).map((queue) => queue.close()));
      if (connection.status === 'ready') await withinTime(queuesClosed).catch(() => {});
      connection.disconnect();
    },
  };
}

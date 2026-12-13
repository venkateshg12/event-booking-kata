import { UnrecoverableError, Worker } from 'bullmq';

import { createQueueRedis } from '../config/redis.js';
import { PermanentJobError } from './errors.js';
import type { JobName } from './payloads.js';
import type { Processors } from './processors/index.js';
import { QUEUE_NAMES, QUEUES } from './queues.js';

type Options = {
  redisUrl: string;
  prefix?: string;
  processors: Processors;
  log?: (line: string) => void;
};

// One BullMQ worker per queue, with that queue's concurrency and rate limit
// (backend/background-jobs §4). The connection waits for Redis however long it is down.
export function startWorkers({
  redisUrl,
  prefix = 'bull',
  processors,
  log = console.error,
}: Options) {
  const connection = createQueueRedis(redisUrl, 'worker');

  const workers = QUEUE_NAMES.map((queue) => {
    const settings = QUEUES[queue];
    const worker = new Worker(
      queue,
      async (job) => {
        const process = processors[job.name as JobName];
        if (!process) throw new UnrecoverableError(`No processor for ${job.name}`);
        try {
          await process(job.data, { id: job.id! });
        } catch (error) {
          // No retry can fix it: failed at once.
          if (error instanceof PermanentJobError) throw new UnrecoverableError(error.message);
          throw error;
        }
      },
      {
        connection,
        prefix,
        concurrency: settings.concurrency,
        ...('limiter' in settings ? { limiter: settings.limiter } : {}),
      },
    );

    worker.on('failed', (job, error) => {
      if (!job) return;
      const final =
        error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
      if (final) log(`job ${job.id} (${job.name}) failed for good: ${error.message}`);
    });
    // Connection problems are reported by the connection itself, once.
    worker.on('error', () => {});
    return worker;
  });

  return {
    // Lets the running jobs finish first. While Redis is down, a running job
    // can't be marked finished anyway, and BullMQ would wait for Redis to
    // come back before closing: so close without waiting. Such a job is
    // found stalled and runs again (at-least-once, backend/background-jobs §5).
    async close() {
      if (connection.status !== 'ready') {
        connection.disconnect();
        await Promise.allSettled(workers.map((worker) => worker.close(true)));
        return;
      }
      await Promise.all(workers.map((worker) => worker.close()));
      connection.disconnect();
    },
  };
}

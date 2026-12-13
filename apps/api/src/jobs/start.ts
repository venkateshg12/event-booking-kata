import { REDIS_URL } from '../constants/env.js';
import type { NotificationReads } from '../repositories/notification.repository.js';
import type { OutboxRepository } from '../repositories/outbox.repository.js';
import type { SentEmailRepository } from '../repositories/sentEmail.repository.js';
import type { Clock } from '../utils/date/date.js';
import type { Mailer } from '../utils/email/mailer.js';
import { createBullJobQueue, createInlineJobQueue, type JobQueue } from './jobQueue.js';
import { createRelay } from './outbox/relay.js';
import type { OutboxSignal } from './outbox/signal.js';
import { createProcessors, type Processors } from './processors/index.js';
import { startWorkers } from './workers.js';

export type JobDeps = {
  outbox: OutboxRepository;
  notifications: NotificationReads;
  sentEmails: SentEmailRepository;
  mailer: Mailer;
  clock: Clock;
  outboxSignal: OutboxSignal;
};

// The relay and the workers (platform/03 §6): inside the API process
// (START_WORKER_IN_API) or in `pnpm worker`. Without Redis, jobs run in this
// process at once, and the relay retries an outbox row whose email failed.
export function startJobs(deps: JobDeps, { redisUrl = REDIS_URL } = {}) {
  let processors: Processors = {};
  const bull = redisUrl ? createBullJobQueue({ redisUrl }) : null;
  const jobQueue: JobQueue = bull ?? createInlineJobQueue(() => processors);

  processors = createProcessors({
    reads: deps.notifications,
    sentEmails: deps.sentEmails,
    mailer: deps.mailer,
    now: deps.clock,
    jobQueue,
  });
  const workers = redisUrl ? startWorkers({ redisUrl, processors }) : null;

  const relay = createRelay({ outbox: deps.outbox, queue: jobQueue, now: deps.clock });
  deps.outboxSignal.onNotify(() => relay.wake());
  relay.start();

  return {
    // The relay first, so nothing new is added; then the running jobs finish.
    async stop() {
      await relay.stop();
      await workers?.close();
      await bull?.close();
    },
  };
}

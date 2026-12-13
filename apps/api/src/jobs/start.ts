import type { Queue } from 'bullmq';

import { REDIS_URL } from '../constants/env.js';
import type { MaintenanceRepository } from '../repositories/maintenance.repository.js';
import type { NotificationReads } from '../repositories/notification.repository.js';
import type { OutboxRepository } from '../repositories/outbox.repository.js';
import type { SentEmailRepository } from '../repositories/sentEmail.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import type { VerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { Clock } from '../utils/date/date.js';
import type { Mailer } from '../utils/email/mailer.js';
import {
  createBullJobQueue,
  createInlineJobQueue,
  inBackground,
  type JobQueue,
} from './jobQueue.js';
import { createRelay } from './outbox/relay.js';
import type { OutboxSignal } from './outbox/signal.js';
import { createProcessors, type Processors } from './processors/index.js';
import { msUntilNextCleanup } from './schedule.js';
import { startWorkers } from './workers.js';

export type JobDeps = {
  outbox: OutboxRepository;
  notifications: NotificationReads;
  sentEmails: SentEmailRepository;
  users: Pick<UserRepository, 'findById'>;
  links: Pick<VerificationLinkRepository, 'replace'>;
  maintenance: MaintenanceRepository;
  mailer: Mailer;
  clock: Clock;
  outboxSignal: OutboxSignal;
};

type Options = {
  redisUrl?: string;
  prefix?: string;
  // false in the API when `pnpm worker` runs the relay, the workers and
  // the cleanup: the API then only adds jobs.
  runWorkers?: boolean;
  // Replaces both console.error (failures) and console.log (the cleanup's
  // summary), so tests stay quiet.
  log?: (line: string) => void;
};

// What the app gets from the jobs: where requests add theirs, and, with
// Redis, the queues for the dashboard and a ping for readiness.
export type StartedJobs = {
  jobQueue: JobQueue;
  queues?: readonly Queue[];
  ping?: () => Promise<void>;
};

const SCHEDULE_RETRY_MS = 60_000;

// The relay, the workers and the cleanup (backend/background-jobs §6): inside the API
// process (START_WORKER_IN_API) or in `pnpm worker`. Without Redis, jobs run
// in this process: the relay's at once (it retries an outbox row whose email
// failed), a request's in the background.
export function startJobs(
  deps: JobDeps,
  { redisUrl = REDIS_URL, prefix, runWorkers = true, log: logLine }: Options = {},
): StartedJobs & { stop(): Promise<void> } {
  const log = logLine ?? console.error;
  let processors: Processors = {};
  const bull = redisUrl ? createBullJobQueue({ redisUrl, prefix }) : null;
  const inline = bull ? null : createInlineJobQueue(() => processors, log);
  const jobQueue: JobQueue = bull ?? inline!;

  processors = createProcessors({
    reads: deps.notifications,
    sentEmails: deps.sentEmails,
    users: deps.users,
    links: deps.links,
    maintenance: deps.maintenance,
    mailer: deps.mailer,
    now: deps.clock,
    jobQueue,
    log: logLine ?? console.log,
  });

  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const later = (ms: number, run: () => void) => {
    if (!stopped) timer = setTimeout(run, ms);
  };

  // With Redis, BullMQ's scheduler runs it at 03:00; tried again each minute
  // while Redis is down at start. Without Redis, a timer does.
  const scheduleCleanup = () => {
    bull!.scheduleCleanup(deps.clock()).catch((error: unknown) => {
      log(`Could not schedule the cleanup, trying again in a minute: ${String(error)}`);
      later(SCHEDULE_RETRY_MS, scheduleCleanup);
    });
  };
  const cleanUpInline = () => {
    const now = deps.clock();
    inline!
      .add('maintenance.cleanup', {}, { jobId: `maintenance-cleanup_${now.toISOString()}` })
      .catch((error: unknown) => log(`cleanup failed: ${String(error)}`));
    later(msUntilNextCleanup(now), cleanUpInline);
  };

  const workers = bull && runWorkers ? startWorkers({ redisUrl, prefix, processors, log }) : null;
  const relay = runWorkers
    ? createRelay({ outbox: deps.outbox, queue: jobQueue, now: deps.clock })
    : null;
  if (relay) {
    deps.outboxSignal.onNotify(() => relay.wake());
    relay.start();
    if (bull) scheduleCleanup();
    else cleanUpInline();
  }

  return {
    jobQueue: bull ?? inBackground(inline!, log),
    queues: bull?.queues,
    ping: bull ? () => bull.ping() : undefined,

    // The relay first, so nothing new is added; then the running jobs finish.
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await relay?.stop();
      await workers?.close();
      await bull?.close();
    },
  };
}

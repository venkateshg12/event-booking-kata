import type { OutboxRepository } from '../../repositories/outbox.repository.js';
import type { JobQueue } from '../jobQueue.js';
import type { JobName, JobPayloads } from '../payloads.js';

// Moves outbox rows to the job queue (backend/background-jobs §3). If Redis is down the
// rows wait in PostgreSQL and go out when it is back. The job id is the row
// id, so a row added twice (a crash before it was marked) runs once.

const SECOND = 1000;
export const BATCH_SIZE = 50;
export const LEASE_MS = 60 * SECOND;
export const MAX_ATTEMPTS = 20;
// Longer than the 5 minutes after which a free Neon database scales to zero
// without a query. A write in this process wakes the relay at once.
export const IDLE_POLL_MS = 10 * 60 * SECOND;
const BUSY_POLL_MS = SECOND;
const MAX_RETRY_MS = 5 * 60 * SECOND;

// 1 s, 2 s, 4 s … after attempt 1, 2, 3 …, at most 5 minutes.
export const retryDelayMs = (attempts: number) =>
  Math.min(SECOND * 2 ** (attempts - 1), MAX_RETRY_MS);

// After a full batch, at once; while rows come, every second; otherwise
// sleep until the next row is due, at most IDLE_POLL_MS.
export function nextPollDelayMs({
  claimed,
  nextAvailableAt,
  now,
}: {
  claimed: number;
  nextAvailableAt: Date | null;
  now: Date;
}) {
  if (claimed >= BATCH_SIZE) return 0;
  if (claimed > 0) return BUSY_POLL_MS;
  if (!nextAvailableAt) return IDLE_POLL_MS;
  return Math.min(Math.max(nextAvailableAt.getTime() - now.getTime(), 0), IDLE_POLL_MS);
}

type Options = {
  outbox: OutboxRepository;
  queue: JobQueue;
  now?: () => Date;
  log?: (line: string) => void;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createRelay({
  outbox,
  queue,
  now = () => new Date(),
  log = console.error,
}: Options) {
  const runOnce = async () => {
    const at = now();
    const rows = await outbox.claim(at, BATCH_SIZE, LEASE_MS);

    for (const row of rows) {
      try {
        // The row was written by our own code with the payload for its type;
        // the processor checks it again.
        const name = row.type as JobName;
        await queue.add(name, row.payload as JobPayloads[typeof name], { jobId: row.id });
        await outbox.markDispatched(row.id, now());
      } catch (error) {
        const attempts = row.attempts + 1;
        if (attempts >= MAX_ATTEMPTS) {
          await outbox.markFailed(row.id, attempts, message(error));
          log(
            `outbox: row ${row.id} (${row.type}) failed after ${attempts} attempts: ${message(error)}`,
          );
        } else {
          await outbox.markRetry(
            row.id,
            attempts,
            new Date(at.getTime() + retryDelayMs(attempts)),
            message(error),
          );
        }
      }
    }
    return { claimed: rows.length };
  };

  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let again = false;
  let stopped = true;

  const schedule = (delayMs: number) => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => void loop(), delayMs);
  };

  // One run at a time; a wake-up during a run makes another run follow it.
  const loop = async () => {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    clearTimeout(timer);
    let delay: number;
    running = (async () => {
      try {
        const { claimed } = await runOnce();
        const nextAvailableAt = claimed === 0 ? await outbox.nextAvailableAt() : null;
        delay = nextPollDelayMs({ claimed, nextAvailableAt, now: now() });
      } catch (error) {
        log(`outbox: the relay failed (${message(error)}), trying again in 1 s`);
        delay = BUSY_POLL_MS;
      }
    })();
    await running;
    running = undefined;
    if (again) {
      again = false;
      delay = 0;
    }
    schedule(delay!);
  };

  return {
    runOnce,
    start() {
      stopped = false;
      void loop();
    },
    // Called by the outbox signal after a write commits.
    wake() {
      void loop();
    },
    // Waits for a run in progress, then no more runs.
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}

export type Relay = ReturnType<typeof createRelay>;

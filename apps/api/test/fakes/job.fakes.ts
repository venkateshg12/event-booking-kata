import { createOutboxSignal } from '../../src/jobs/outbox/signal.js';
import type { JobDeps } from '../../src/jobs/start.js';
import type { CleanupCounts } from '../../src/repositories/maintenance.repository.js';
import type { Mail } from '../../src/utils/email/mailer.js';

// Everything startJobs needs, in memory: an empty outbox, no users, and a
// cleanup that only counts its runs. The clock follows Date, so fake timers
// move it.
export function createFakeJobDeps(clock: () => Date = () => new Date()) {
  const sent: Mail[] = [];
  const cleanups: Date[] = [];
  const none: CleanupCounts = { sessions: 0, links: 0, outbox: 0, sentEmails: 0 };

  const deps: JobDeps = {
    outbox: {
      claim: async () => [],
      markDispatched: async () => {},
      markRetry: async () => {},
      markFailed: async () => {},
      nextAvailableAt: async () => null,
    },
    notifications: {
      bookingEmail: async () => null,
      eventCancelledEmail: async () => null,
      cancelledBookers: async () => null,
    },
    sentEmails: { has: async () => false, record: async () => {} },
    users: { findById: async () => null },
    links: { replace: async () => {} },
    maintenance: {
      async cleanup(at) {
        cleanups.push(at);
        return none;
      },
    },
    mailer: { send: async (mail) => void sent.push(mail) },
    clock,
    outboxSignal: createOutboxSignal(),
  };

  return { deps, sent, cleanups };
}

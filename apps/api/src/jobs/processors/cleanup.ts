import type { MaintenanceRepository } from '../../repositories/maintenance.repository.js';
import { parsePayload } from '../payloads.js';
import type { Processor } from './index.js';

export type CleanupDeps = {
  maintenance: MaintenanceRepository;
  now: () => Date;
  log?: (line: string) => void;
};

// maintenance.cleanup (backend/background-jobs J6): deletes what can never be used
// again, and says how much.
export const processCleanup =
  ({ maintenance, now, log = console.log }: CleanupDeps): Processor =>
  async (payload) => {
    parsePayload('maintenance.cleanup', payload);
    const deleted = await maintenance.cleanup(now());
    log(
      `cleanup: ${deleted.sessions} sessions, ${deleted.links} links, ` +
        `${deleted.outbox} outbox rows, ${deleted.sentEmails} sent-email keys deleted`,
    );
  };

import type { MaintenanceRepository } from '../../repositories/maintenance.repository.js';
import type { NotificationReads } from '../../repositories/notification.repository.js';
import type { JobQueue } from '../jobQueue.js';
import type { JobName } from '../payloads.js';
import { processAuthActivation, processAuthReset, type AuthEmailDeps } from './authEmails.js';
import { processCleanup } from './cleanup.js';
import type { DeliveryDeps } from './deliver.js';
import { processEmailSend } from './emailSend.js';
import {
  processBookingCancelled,
  processBookingConfirmed,
  processEventCancelled,
} from './notifications.js';

// What a job does: plain functions of their dependencies, so tests call them
// with fakes and no BullMQ (backend/background-jobs §8).
export type Processor = (payload: unknown, job: { id: string }) => Promise<void>;
export type Processors = Partial<Record<JobName, Processor>>;

// The auth and cleanup processors need more; each is there when its
// dependencies are given.
export type ProcessorDeps = DeliveryDeps & {
  reads: NotificationReads;
  jobQueue: JobQueue;
  users?: AuthEmailDeps['users'];
  links?: AuthEmailDeps['links'];
  maintenance?: MaintenanceRepository;
  log?: (line: string) => void;
};

export function createProcessors(deps: ProcessorDeps): Processors {
  const { users, links, maintenance } = deps;
  return {
    'booking.confirmed': processBookingConfirmed(deps),
    'booking.cancelled': processBookingCancelled(deps),
    'event.cancelled': processEventCancelled(deps),
    'email.send': processEmailSend(deps),
    ...(users && links
      ? {
          'auth.activation': processAuthActivation({ ...deps, users, links }),
          'auth.reset': processAuthReset({ ...deps, users, links }),
        }
      : {}),
    ...(maintenance ? { 'maintenance.cleanup': processCleanup({ ...deps, maintenance }) } : {}),
  };
}

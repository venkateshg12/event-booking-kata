import type { NotificationReads } from '../../repositories/notification.repository.js';
import type { SentEmailRepository } from '../../repositories/sentEmail.repository.js';
import type { Mailer } from '../../utils/email/mailer.js';
import type { JobQueue } from '../jobQueue.js';
import type { JobName } from '../payloads.js';
import { processEmailSend } from './emailSend.js';
import {
  processBookingCancelled,
  processBookingConfirmed,
  processEventCancelled,
} from './notifications.js';

// What a job does: plain functions of their dependencies, so tests call them
// with fakes and no BullMQ (platform/03 §8).
export type Processor = (payload: unknown, job: { id: string }) => Promise<void>;
export type Processors = Partial<Record<JobName, Processor>>;

export type ProcessorDeps = {
  reads: NotificationReads;
  sentEmails: SentEmailRepository;
  mailer: Mailer;
  now: () => Date;
  jobQueue: JobQueue;
};

export const createProcessors = (deps: ProcessorDeps): Processors => ({
  'booking.confirmed': processBookingConfirmed(deps),
  'booking.cancelled': processBookingCancelled(deps),
  'event.cancelled': processEventCancelled(deps),
  'email.send': processEmailSend(deps),
});

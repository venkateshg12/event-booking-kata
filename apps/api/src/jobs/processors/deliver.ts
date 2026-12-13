import type { SentEmailRepository } from '../../repositories/sentEmail.repository.js';
import { MailerError, type Mail, type Mailer } from '../../utils/email/mailer.js';
import { PermanentJobError } from '../errors.js';

export type DeliveryDeps = {
  sentEmails: SentEmailRepository;
  mailer: Mailer;
  now: () => Date;
};

// Gmail's answer says whether trying again can help: 429 (quota) and 5xx
// can; any other 4xx (a bad address) can't. No status (a network error, a
// refresh token being fixed) is tried again.
const isPermanent = (error: unknown) =>
  error instanceof MailerError &&
  error.status !== undefined &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 429;

// Sends one job's email and records the job id in SentEmail (backend/background-jobs
// §5). The caller checks SentEmail first, so a retried job doesn't send
// again; only a crash between Gmail's answer and the write can send twice.
export async function deliver(
  { sentEmails, mailer, now }: DeliveryDeps,
  jobId: string,
  mail: Mail,
) {
  try {
    await mailer.send(mail);
  } catch (error) {
    if (isPermanent(error)) throw new PermanentJobError((error as Error).message);
    throw error;
  }
  await sentEmails.record(jobId, now());
}

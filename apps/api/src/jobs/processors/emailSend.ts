import type { NotificationReads } from '../../repositories/notification.repository.js';
import type { SentEmailRepository } from '../../repositories/sentEmail.repository.js';
import { MailerError, type Mail, type Mailer } from '../../utils/email/mailer.js';
import {
  bookingCancelledEmail,
  bookingConfirmedEmail,
  eventCancelledEmail,
} from '../../utils/email/templates.js';
import { PermanentJobError } from '../errors.js';
import { parsePayload, type EmailJob } from '../payloads.js';
import type { Processor } from './index.js';

type Deps = {
  reads: NotificationReads;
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

// The email, from fresh data; null when there is nothing to send any more.
async function render(reads: NotificationReads, job: EmailJob): Promise<Mail | null> {
  switch (job.template) {
    case 'booking.confirmed':
    case 'booking.cancelled': {
      const booking = await reads.bookingEmail(job.bookingId);
      if (!booking) throw new PermanentJobError(`Booking ${job.bookingId} no longer exists`);
      const details = {
        name: booking.user.name,
        event: booking.event,
        tickets: booking.tickets,
        totalPrice: booking.totalPrice,
      };
      if (job.template === 'booking.confirmed') {
        // Cancelled before this went out: the cancellation email says it all.
        return booking.status === 'CONFIRMED'
          ? bookingConfirmedEmail(booking.user.email, details)
          : null;
      }
      return booking.status === 'CANCELLED'
        ? bookingCancelledEmail(booking.user.email, details)
        : null;
    }
    case 'event.cancelled': {
      const cancelled = await reads.eventCancelledEmail(job.eventId, job.userId);
      if (!cancelled) {
        throw new PermanentJobError(
          `No booking of ${job.userId} was cancelled with event ${job.eventId}`,
        );
      }
      return eventCancelledEmail(cancelled.user.email, {
        name: cancelled.user.name,
        event: cancelled.event,
        bookings: cancelled.bookings,
      });
    }
  }
}

// One email.send job delivers one email (platform/03 §5). SentEmail is
// checked before and written after, so a retried job doesn't send again;
// only a crash between Gmail's answer and that write can send twice.
export const processEmailSend =
  ({ reads, sentEmails, mailer, now }: Deps): Processor =>
  async (payload, job) => {
    const email = parsePayload('email.send', payload);
    if (await sentEmails.has(job.id)) return;

    const mail = await render(reads, email);
    if (!mail) return;

    try {
      await mailer.send(mail);
    } catch (error) {
      if (isPermanent(error)) throw new PermanentJobError((error as Error).message);
      throw error;
    }
    await sentEmails.record(job.id, now());
  };

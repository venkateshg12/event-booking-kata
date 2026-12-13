import type { NotificationReads } from '../../repositories/notification.repository.js';
import type { Mail } from '../../utils/email/mailer.js';
import {
  bookingCancelledEmail,
  bookingConfirmedEmail,
  eventCancelledEmail,
} from '../../utils/email/templates.js';
import { PermanentJobError } from '../errors.js';
import { parsePayload, type EmailJob } from '../payloads.js';
import { deliver, type DeliveryDeps } from './deliver.js';
import type { Processor } from './index.js';

type Deps = DeliveryDeps & { reads: NotificationReads };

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

// One email.send job delivers one email, at most once per job id as far as
// the app can tell (backend/background-jobs §5).
export const processEmailSend =
  ({ reads, ...delivery }: Deps): Processor =>
  async (payload, job) => {
    const email = parsePayload('email.send', payload);
    if (await delivery.sentEmails.has(job.id)) return;

    const mail = await render(reads, email);
    if (mail) await deliver(delivery, job.id, mail);
  };

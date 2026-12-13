import type { NotificationReads } from '../../repositories/notification.repository.js';
import { PermanentJobError } from '../errors.js';
import type { JobQueue } from '../jobQueue.js';
import { parsePayload } from '../payloads.js';
import type { Processor } from './index.js';

// A notification job decides who to email and adds one email.send job per
// person (backend/background-jobs §4). BullMQ job ids can't hold ':', so parts are
// joined with '_' (ids are UUIDs, which already hold '-'). The same input
// gives the same ids, so running again adds nothing twice.

export const FAN_OUT_PAGE_SIZE = 100;

export const processBookingConfirmed =
  ({ jobQueue }: { jobQueue: JobQueue }): Processor =>
  async (payload) => {
    const { bookingId } = parsePayload('booking.confirmed', payload);
    await jobQueue.add(
      'email.send',
      { template: 'booking.confirmed', bookingId },
      { jobId: `booking-confirmed_${bookingId}` },
    );
  };

export const processBookingCancelled =
  ({ jobQueue }: { jobQueue: JobQueue }): Processor =>
  async (payload) => {
    const { bookingId } = parsePayload('booking.cancelled', payload);
    await jobQueue.add(
      'email.send',
      { template: 'booking.cancelled', bookingId },
      { jobId: `booking-cancelled_${bookingId}` },
    );
  };

// Everyone whose booking the delete cancelled, one email each however many
// bookings they had, read 100 people at a time.
export const processEventCancelled =
  ({ reads, jobQueue }: { reads: NotificationReads; jobQueue: JobQueue }): Processor =>
  async (payload) => {
    const { eventId } = parsePayload('event.cancelled', payload);
    let after: string | null = null;

    for (;;) {
      const userIds = await reads.cancelledBookers(eventId, after, FAN_OUT_PAGE_SIZE);
      if (userIds === null) throw new PermanentJobError(`Event ${eventId} is not deleted`);
      for (const userId of userIds) {
        await jobQueue.add(
          'email.send',
          { template: 'event.cancelled', eventId, userId },
          { jobId: `event-cancelled_${eventId}_${userId}` },
        );
      }
      if (userIds.length < FAN_OUT_PAGE_SIZE) return;
      after = userIds.at(-1)!;
    }
  };

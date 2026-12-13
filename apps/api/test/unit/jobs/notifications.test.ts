import { beforeEach, describe, expect, it } from 'vitest';

import { PermanentJobError } from '../../../src/jobs/errors.js';
import type { JobQueue } from '../../../src/jobs/jobQueue.js';
import {
  FAN_OUT_PAGE_SIZE,
  processBookingCancelled,
  processBookingConfirmed,
  processEventCancelled,
} from '../../../src/jobs/processors/notifications.js';
import type { NotificationReads } from '../../../src/repositories/notification.repository.js';

// backend/background-jobs §4 (J4): a notification job decides who to email and adds one
// email.send job per person. BullMQ ids can't hold ':', so the parts are
// joined with '_' (ids are UUIDs, which already hold '-').
let added: { name: string; payload: unknown; jobId: string }[];
let pages: (string | null)[];
let bookers: string[] | null;

const jobQueue: JobQueue = {
  async add(name, payload, { jobId }) {
    added.push({ name, payload, jobId });
  },
};

const reads: NotificationReads = {
  bookingEmail: async () => null,
  eventCancelledEmail: async () => null,
  async cancelledBookers(_eventId, after, take) {
    pages.push(after);
    if (bookers === null) return null;
    const start = after === null ? 0 : bookers.indexOf(after) + 1;
    return bookers.slice(start, start + take);
  },
};

beforeEach(() => {
  added = [];
  pages = [];
  bookers = [];
});

describe('booking.confirmed and booking.cancelled', () => {
  it('add one email for the booking', async () => {
    await processBookingConfirmed({ jobQueue })({ bookingId: 'b1' }, { id: 'row-1' });
    await processBookingCancelled({ jobQueue })({ bookingId: 'b1' }, { id: 'row-2' });

    expect(added).toEqual([
      {
        name: 'email.send',
        payload: { template: 'booking.confirmed', bookingId: 'b1' },
        jobId: 'booking-confirmed_b1',
      },
      {
        name: 'email.send',
        payload: { template: 'booking.cancelled', bookingId: 'b1' },
        jobId: 'booking-cancelled_b1',
      },
    ]);
  });

  it('refuse a malformed payload as permanent', async () => {
    await expect(processBookingConfirmed({ jobQueue })({}, { id: 'row-1' })).rejects.toThrow(
      PermanentJobError,
    );
    expect(added).toEqual([]);
  });
});

describe('event.cancelled', () => {
  it(`adds one email per person, reading ${FAN_OUT_PAGE_SIZE} at a time`, async () => {
    expect(FAN_OUT_PAGE_SIZE).toBe(100);
    bookers = Array.from({ length: 250 }, (_, n) => `user-${String(n).padStart(3, '0')}`);

    await processEventCancelled({ reads, jobQueue })({ eventId: 'e1' }, { id: 'row-1' });

    expect(added).toHaveLength(250);
    expect(new Set(added.map((job) => job.jobId)).size).toBe(250);
    expect(added[0]).toEqual({
      name: 'email.send',
      payload: { template: 'event.cancelled', eventId: 'e1', userId: 'user-000' },
      jobId: 'event-cancelled_e1_user-000',
    });
    expect(pages).toEqual([null, 'user-099', 'user-199']);
    expect(added.every((job) => !job.jobId.includes(':'))).toBe(true);
  });

  it('adds nothing when no booking was cancelled', async () => {
    await processEventCancelled({ reads, jobQueue })({ eventId: 'e1' }, { id: 'row-1' });

    expect(added).toEqual([]);
  });

  it('makes an event that is not deleted permanent', async () => {
    bookers = null;

    await expect(
      processEventCancelled({ reads, jobQueue })({ eventId: 'e1' }, { id: 'row-1' }),
    ).rejects.toThrow(PermanentJobError);
  });

  // Run again after a crash: the same ids, so BullMQ ignores the repeats.
  it('gives the same job ids when it runs again', async () => {
    bookers = ['u1', 'u2'];
    await processEventCancelled({ reads, jobQueue })({ eventId: 'e1' }, { id: 'row-1' });
    const first = added.map((job) => job.jobId);
    added = [];

    await processEventCancelled({ reads, jobQueue })({ eventId: 'e1' }, { id: 'row-1' });

    expect(added.map((job) => job.jobId)).toEqual(first);
  });
});

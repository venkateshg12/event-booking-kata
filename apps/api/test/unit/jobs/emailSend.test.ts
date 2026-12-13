import { beforeEach, describe, expect, it } from 'vitest';

import { PermanentJobError } from '../../../src/jobs/errors.js';
import { processEmailSend } from '../../../src/jobs/processors/emailSend.js';
import type {
  BookingEmailData,
  EventCancelledEmailData,
  NotificationReads,
} from '../../../src/repositories/notification.repository.js';
import type { SentEmailRepository } from '../../../src/repositories/sentEmail.repository.js';
import { MailerError, type Mail } from '../../../src/utils/email/mailer.js';

// backend/background-jobs §5 (J3): one email.send job delivers one email, read fresh from
// the database, at most once per job id as far as the app can tell.
const now = new Date('2027-03-01T10:00:00.000Z');
const event = {
  name: 'Rock Night',
  venue: 'Palace Grounds',
  startsAt: new Date('2027-03-06T13:00:00.000Z'),
};
const asha = { name: 'Asha Rao', email: 'asha@example.com' };

let bookings: Map<string, BookingEmailData>;
let cancellations: Map<string, EventCancelledEmailData>;
let sent: Mail[];
let recorded: Map<string, Date>;
let mailerError: Error | undefined;

const reads: NotificationReads = {
  bookingEmail: async (id) => bookings.get(id) ?? null,
  eventCancelledEmail: async (eventId, userId) => cancellations.get(`${eventId}/${userId}`) ?? null,
  cancelledBookers: async () => [],
};
const sentEmails: SentEmailRepository = {
  has: async (key) => recorded.has(key),
  record: async (key, at) => void recorded.set(key, at),
};
const mailer = {
  send: async (mail: Mail) => {
    if (mailerError) throw mailerError;
    sent.push(mail);
  },
};

const process = processEmailSend({ reads, sentEmails, mailer, now: () => now });

beforeEach(() => {
  bookings = new Map([
    ['b1', { status: 'CONFIRMED', tickets: 2, totalPrice: 100000, user: asha, event }],
    ['b2', { status: 'CANCELLED', tickets: 2, totalPrice: 100000, user: asha, event }],
  ]);
  cancellations = new Map([
    [
      'e1/u1',
      {
        user: asha,
        event,
        bookings: [
          { tickets: 2, totalPrice: 100000 },
          { tickets: 1, totalPrice: 50000 },
        ],
      },
    ],
  ]);
  sent = [];
  recorded = new Map();
  mailerError = undefined;
});

describe('booking.confirmed', () => {
  it('emails the booker the details, and records the job as sent', async () => {
    await process(
      { template: 'booking.confirmed', bookingId: 'b1' },
      { id: 'booking-confirmed_b1' },
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: 'asha@example.com',
      subject: 'Booking confirmed: Rock Night',
    });
    expect(sent[0]!.text).toContain('2 tickets');
    expect(recorded.get('booking-confirmed_b1')).toEqual(now);
  });

  it('sends nothing for a booking cancelled before the email went out', async () => {
    bookings.set('b1', { ...bookings.get('b1')!, status: 'CANCELLED' });

    await process(
      { template: 'booking.confirmed', bookingId: 'b1' },
      { id: 'booking-confirmed_b1' },
    );

    expect(sent).toEqual([]);
  });
});

describe('booking.cancelled', () => {
  it('emails the booker what was cancelled', async () => {
    await process(
      { template: 'booking.cancelled', bookingId: 'b2' },
      { id: 'booking-cancelled_b2' },
    );

    expect(sent[0]).toMatchObject({
      to: 'asha@example.com',
      subject: 'Booking cancelled: Rock Night',
    });
  });
});

describe('event.cancelled', () => {
  it('sends one email listing every booking the delete cancelled', async () => {
    await process(
      { template: 'event.cancelled', eventId: 'e1', userId: 'u1' },
      { id: 'event-cancelled_e1_u1' },
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: 'asha@example.com',
      subject: 'Event cancelled: Rock Night',
    });
    expect(sent[0]!.text).toContain('2 tickets');
    expect(sent[0]!.text).toContain('1 ticket');
  });
});

describe('sent once', () => {
  it('skips a job already in SentEmail', async () => {
    recorded.set('booking-confirmed_b1', now);

    await process(
      { template: 'booking.confirmed', bookingId: 'b1' },
      { id: 'booking-confirmed_b1' },
    );

    expect(sent).toEqual([]);
  });
});

describe('failures', () => {
  it.each([
    ['Gmail rate limiting (429)', new MailerError('Too many', 429)],
    ['a Gmail server error (503)', new MailerError('Unavailable', 503)],
    ['a network error', new Error('fetch failed')],
  ])('throws %s as it is, to be retried, and records nothing', async (_case, error) => {
    mailerError = error;

    await expect(
      process({ template: 'booking.confirmed', bookingId: 'b1' }, { id: 'job-1' }),
    ).rejects.toBe(error);
    expect(recorded.size).toBe(0);
  });

  it('makes a Gmail 400 (a bad address) permanent', async () => {
    mailerError = new MailerError('Invalid To header', 400);

    await expect(
      process({ template: 'booking.confirmed', bookingId: 'b1' }, { id: 'job-1' }),
    ).rejects.toThrow(PermanentJobError);
  });

  it.each([
    ['a booking that no longer exists', { template: 'booking.confirmed', bookingId: 'gone' }],
    [
      'a cancelled booking that no longer exists',
      { template: 'booking.cancelled', bookingId: 'gone' },
    ],
    [
      'an event cancellation with nothing to tell',
      { template: 'event.cancelled', eventId: 'e1', userId: 'nobody' },
    ],
    ['a malformed payload', { template: 'booking.confirmed' }],
  ])('makes %s permanent, and sends nothing', async (_case, payload) => {
    await expect(process(payload, { id: 'job-1' })).rejects.toThrow(PermanentJobError);
    expect(sent).toEqual([]);
  });
});

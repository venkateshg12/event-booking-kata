import { describe, expect, it } from 'vitest';

import { parsePayload } from '../../../src/jobs/payloads.js';
import { PermanentJobError } from '../../../src/jobs/errors.js';

// Payloads hold ids only, and are checked when a job starts: a malformed one
// is a permanent failure, not five retries (backend/background-jobs §8).
describe('parsePayload', () => {
  it('reads each job payload', () => {
    expect(parsePayload('booking.confirmed', { bookingId: 'b1' })).toEqual({ bookingId: 'b1' });
    expect(parsePayload('event.cancelled', { eventId: 'e1' })).toEqual({ eventId: 'e1' });
    expect(
      parsePayload('email.send', { template: 'event.cancelled', eventId: 'e1', userId: 'u1' }),
    ).toEqual({ template: 'event.cancelled', eventId: 'e1', userId: 'u1' });
  });

  it.each([
    ['booking.confirmed', {}],
    ['booking.cancelled', { bookingId: '' }],
    ['event.cancelled', { eventId: 42 }],
    ['email.send', { template: 'booking.confirmed' }],
    ['email.send', { template: 'unknown', bookingId: 'b1' }],
    ['email.send', null],
  ] as const)('refuses a bad %s payload as permanent: %j', (name, payload) => {
    expect(() => parsePayload(name, payload)).toThrow(PermanentJobError);
  });

  it('drops anything but the ids, such as an email address', () => {
    expect(parsePayload('booking.confirmed', { bookingId: 'b1', email: 'a@b.c' })).toEqual({
      bookingId: 'b1',
    });
  });
});

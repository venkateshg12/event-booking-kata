import { describe, expect, it } from 'vitest';

import { bookTicketsSchema, idempotencyKeySchema, myBookingsSchema } from './booking.js';

describe('bookTicketsSchema (B1)', () => {
  // The event is in the URL (POST /api/events/:id/book), so the body is only the count.
  it.each([1, 7])('accepts %i tickets', (tickets) => {
    expect(bookTicketsSchema.parse({ tickets })).toEqual({ tickets });
  });

  it('ignores an event id in the body', () => {
    expect(bookTicketsSchema.parse({ eventId: 'event-1', tickets: 2 })).toEqual({ tickets: 2 });
  });

  it.each([0, 8, -1, 1.5, '2', undefined, null])(
    'rejects %j tickets with one plain message',
    (tickets) => {
      const result = bookTicketsSchema.safeParse({ tickets });

      expect(result.error?.issues.map(({ path, message }) => ({ path, message }))).toEqual([
        { path: ['tickets'], message: 'Choose a whole number of tickets from 1 to 7' },
      ]);
    },
  );
});

describe('idempotencyKeySchema', () => {
  it.each(['a', 'key-1', '0b6a9f2e-4c1d-4b8e-9f00-1a2b3c4d5e6f', 'k'.repeat(255)])(
    'accepts %j',
    (key) => {
      expect(idempotencyKeySchema.parse(key)).toBe(key);
    },
  );

  it.each(['', 'k'.repeat(256), 'my key', 'tab\tkey', 'clé'])('rejects %j', (key) => {
    expect(idempotencyKeySchema.safeParse(key).error?.issues[0]?.message).toBe(
      'Idempotency-Key must be 1 to 255 visible characters, with no spaces',
    );
  });
});

describe('myBookingsSchema (B9)', () => {
  it('shows every booking when no tab is given', () => {
    expect(myBookingsSchema.parse({})).toEqual({ tab: 'all' });
  });

  it.each(['all', 'upcoming', 'past', 'cancelled'])('accepts the %s tab', (tab) => {
    expect(myBookingsSchema.parse({ tab })).toEqual({ tab });
  });

  it('rejects an unknown tab', () => {
    expect(myBookingsSchema.safeParse({ tab: 'old' }).success).toBe(false);
  });
});

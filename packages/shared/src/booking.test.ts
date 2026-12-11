import { describe, expect, it } from 'vitest';

import { bookTicketsSchema, myBookingsSchema } from './booking.js';

describe('bookTicketsSchema (B1)', () => {
  it.each([1, 7])('accepts %i tickets', (tickets) => {
    expect(bookTicketsSchema.parse({ eventId: 'event-1', tickets })).toEqual({
      eventId: 'event-1',
      tickets,
    });
  });

  it.each([0, 8, -1, 1.5, '2', undefined])('rejects %j tickets', (tickets) => {
    expect(bookTicketsSchema.safeParse({ eventId: 'event-1', tickets }).success).toBe(false);
  });

  it('rejects a missing event', () => {
    expect(bookTicketsSchema.safeParse({ tickets: 2 }).success).toBe(false);
    expect(bookTicketsSchema.safeParse({ eventId: '', tickets: 2 }).success).toBe(false);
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

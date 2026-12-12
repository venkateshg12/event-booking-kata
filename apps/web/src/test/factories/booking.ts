import type { PublicBooking } from '@event-booking/shared';

export const makeBooking = (overrides: Partial<PublicBooking> = {}): PublicBooking => ({
  id: 'booking-1',
  tickets: 2,
  totalPrice: 100000,
  status: 'CONFIRMED',
  bookedAt: '2026-12-12T10:00:00.000Z',
  cancelledAt: null,
  event: {
    id: 'evt-1',
    code: 'ROCK-2027',
    name: 'Rock Night',
    venue: 'Palace Grounds',
    startsAt: '2027-03-06T13:00:00.000Z',
  },
  ...overrides,
});

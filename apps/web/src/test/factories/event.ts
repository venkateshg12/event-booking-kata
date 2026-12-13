import type { PublicEvent } from '@event-booking/shared';

// 2027-03-06T13:00:00Z is Saturday 6 March, 6:30 PM in Asia/Kolkata (the tests' TZ).
export const makeEvent = (overrides: Partial<PublicEvent> = {}): PublicEvent => ({
  id: 'evt-1',
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert',
  startsAt: '2027-03-06T13:00:00.000Z',
  price: 50000,
  seatsAvailable: 48,
  sellingFast: false,
  description: null,
  ...overrides,
});

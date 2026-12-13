import { describe, expect, it } from 'vitest';

import { makeEvent } from '@/test/factories/event';

import { seatState } from './seatState';

const now = new Date('2027-03-01T00:00:00.000Z');

// One answer for what a card, the event page and the dialog show (pages-and-components §5).
describe('seatState', () => {
  it.each([
    ['available', 48, 'available'],
    ['few at 10 seats', 10, 'few'],
    ['few at 1 seat', 1, 'few'],
    ['sold out at 0', 0, 'soldOut'],
  ] as const)('is %s', (_case, seatsAvailable, state) => {
    expect(seatState(makeEvent({ seatsAvailable }), now)).toBe(state);
  });

  // E16: "Only n left" says more than "Selling fast", so it comes first.
  it.each([
    ['selling fast with 11 seats', 11, 'sellingFast'],
    ['few at 10 seats, though selling fast', 10, 'few'],
    ['sold out, whatever it was', 0, 'soldOut'],
  ] as const)('is %s', (_case, seatsAvailable, state) => {
    expect(seatState(makeEvent({ seatsAvailable, sellingFast: true }), now)).toBe(state);
  });

  it('is started once the start time has come, even when sold out', () => {
    const event = makeEvent({ startsAt: now.toISOString(), seatsAvailable: 0 });

    expect(seatState(event, now)).toBe('started');
  });
});

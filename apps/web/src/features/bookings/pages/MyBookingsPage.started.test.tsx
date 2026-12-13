import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeBooking } from '@/test/factories/booking';
import { makeUser } from '@/test/factories/user';
import { fakeBookingApi } from '@/test/fakeBookingApi';
import { renderApp } from '@/test/renderApp';

// Audit problem 21 on My bookings: when the event starts while the page is
// open, its booking can't be cancelled any more (B7), so Cancel goes and the
// card says Ended, without a reload.
const rock = makeBooking({
  id: 'b-rock',
  event: {
    id: 'evt-1',
    code: 'ROCK-2027',
    name: 'Rock Night',
    venue: 'Palace Grounds',
    startsAt: '2027-03-06T13:00:00.000Z',
  },
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2027-03-06T12:59:30.000Z')); // 30 s before it starts
});
afterEach(() => {
  vi.useRealTimers();
});

describe('My bookings: an event that starts while the page is open', () => {
  it('takes away Cancel and shows Ended', async () => {
    fakeBookingApi([rock]);
    renderApp({ route: '/bookings', signedIn: makeUser() });
    const list = within(await screen.findByRole('list', { name: 'Bookings' }));
    expect(
      await list.findByRole('button', { name: 'Cancel booking for Rock Night' }),
    ).toBeEnabled();

    await act(() => vi.advanceTimersByTimeAsync(31_000));

    expect(await list.findByText('Ended')).toBeVisible();
    expect(
      list.queryByRole('button', { name: 'Cancel booking for Rock Night' }),
    ).not.toBeInTheDocument();
  });
});

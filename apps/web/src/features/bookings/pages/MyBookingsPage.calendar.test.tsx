import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeBooking } from '@/test/factories/booking';
import { makeUser } from '@/test/factories/user';
import { fakeBookingApi } from '@/test/fakeBookingApi';
import { renderApp } from '@/test/renderApp';

// X3 on My bookings: Add to calendar on confirmed bookings of events that
// have not started.
const booking = (id: string, name: string, startsAt: string, status = 'CONFIRMED' as const) =>
  makeBooking({
    id: `b-${id}`,
    status,
    event: { id, code: id.toUpperCase(), name, venue: 'Palace Grounds', startsAt },
  });
const rock = booking('evt-1', 'Rock Night', '2099-03-06T13:00:00.000Z');
const old = booking('evt-4', 'Old Fest', '2020-01-10T13:00:00.000Z');
const gig = {
  ...booking('evt-3', 'Cancelled Gig', '2099-05-20T13:00:00.000Z'),
  status: 'CANCELLED' as const,
  cancelledAt: '2026-12-12T08:00:00.000Z',
};

const openBookings = async () => {
  fakeBookingApi([rock, gig, old]);
  const result = renderApp({ route: '/bookings', signedIn: makeUser() });
  const list = within(await screen.findByRole('list', { name: 'Bookings' }));
  return { ...result, list };
};

describe('My bookings: add to calendar', () => {
  it('is offered for a confirmed, upcoming booking only', async () => {
    const { list } = await openBookings();

    expect(list.getByRole('button', { name: 'Add to calendar: Rock Night' })).toBeEnabled();
    expect(list.getAllByRole('button', { name: /^Add to calendar/ })).toHaveLength(1);
  });

  it('puts the event, and its link, in Google Calendar or an .ics file', async () => {
    const { list, user } = await openBookings();

    await user.click(list.getByRole('button', { name: 'Add to calendar: Rock Night' }));

    const link = `${window.location.origin}/events/evt-1`;
    const google = await screen.findByRole('menuitem', { name: 'Google Calendar' });
    expect(new URL(google.getAttribute('href')!).searchParams.get('details')).toContain(link);
    const file = screen.getByRole('menuitem', { name: 'Download .ics' });
    expect(file).toHaveAttribute('download', 'rock-night.ics');
    expect(decodeURIComponent(file.getAttribute('href')!)).toContain('LOCATION:Palace Grounds\r\n');
  });
});

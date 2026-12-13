import type { PublicBooking } from '@event-booking/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';

import { queryClient } from '@/lib/queryClient';
import { failReply, pageReply } from '@/test/envelope';
import { makeBooking } from '@/test/factories/booking';
import { makeEvent } from '@/test/factories/event';
import { makeUser } from '@/test/factories/user';
import { fakeBookingApi } from '@/test/fakeBookingApi';
import { fakeEventApi } from '@/test/fakeEventApi';
import { renderApp } from '@/test/renderApp';

const asha = makeUser();

// Events far in the future and far in the past, so "started" does not depend on today's date.
const FUTURE = '2099-03-06T13:00:00.000Z'; // Friday 6 March 2099, 6:30 PM in Asia/Kolkata
const LATER = '2099-05-20T13:00:00.000Z';
const PAST = '2020-01-10T13:00:00.000Z';

const event = (id: string, name: string, startsAt: string) => ({
  id,
  code: id.toUpperCase(),
  name,
  venue: 'Palace Grounds',
  startsAt,
});

// Newest booking first: rock (11 Dec), jazz (10 Dec), gig (6 Dec), old (2019).
const rock = makeBooking({
  id: 'b-rock',
  tickets: 2,
  totalPrice: 100000,
  bookedAt: '2026-12-11T10:00:00.000Z',
  event: event('evt-1', 'Rock Night', FUTURE),
});
const jazz = makeBooking({
  id: 'b-jazz',
  tickets: 1,
  totalPrice: 80000,
  bookedAt: '2026-12-10T10:00:00.000Z',
  event: event('evt-2', 'Jazz Evening', LATER),
});
const gig = makeBooking({
  id: 'b-gig',
  tickets: 3,
  totalPrice: 150000,
  status: 'CANCELLED',
  cancelledAt: '2026-12-12T08:00:00.000Z',
  bookedAt: '2026-12-06T10:00:00.000Z',
  event: event('evt-3', 'Cancelled Gig', LATER),
});
const old = makeBooking({
  id: 'b-old',
  tickets: 1,
  totalPrice: 20000,
  bookedAt: '2019-12-01T10:00:00.000Z',
  event: event('evt-4', 'Old Fest', PAST),
});
const everything = [old, gig, rock, jazz]; // the fake sorts them, like the API

async function openBookings(
  route = '/bookings',
  bookings: PublicBooking[] = everything,
  options?: Parameters<typeof fakeBookingApi>[1],
) {
  const api = fakeBookingApi(bookings, options);
  const result = renderApp({ route, signedIn: asha });
  return { ...result, api };
}

// The cards, one list item per booking.
const cardList = async () => within(await screen.findByRole('list', { name: 'Bookings' }));
async function cardFor(name: string) {
  const list = await cardList();
  const found = list
    .getAllByRole('listitem')
    .find((item) => within(item).queryByRole('link', { name }));
  if (!found) throw new Error(`No card for ${name}`);
  return within(found);
}

// The event name on each card, top to bottom (the name is each card's first link).
const namesOnPage = async () =>
  (await cardList())
    .getAllByRole('listitem')
    .map((card) => within(card).getAllByRole('link')[0]?.textContent);
const cancelButton = (card: ReturnType<typeof within>) =>
  card.getByRole('button', { name: /^Cancel/ });

// Opens the page, presses Cancel on one card and leaves the warning popup open.
async function askToCancel(name = 'Rock Night', options?: Parameters<typeof fakeBookingApi>[1]) {
  const opened = await openBookings('/bookings', everything, options);
  await opened.user.click(cancelButton(await cardFor(name)));
  const popup = within(await screen.findByRole('dialog', { name: 'Cancel this booking?' }));
  return { ...opened, popup };
}

describe('My bookings: the tabs', () => {
  it('opens on All, with the four tabs', async () => {
    await openBookings();

    expect(await screen.findByRole('tab', { name: 'All', selected: true })).toBeVisible();
    for (const name of ['Upcoming', 'Past', 'Cancelled']) {
      expect(screen.getByRole('tab', { name, selected: false })).toBeVisible();
    }
    expect(await namesOnPage()).toHaveLength(4);
  });

  it('points no tab at a panel, because the page has none', async () => {
    await openBookings();

    for (const tab of await screen.findAllByRole('tab')) {
      expect(tab).not.toHaveAttribute('aria-controls');
    }
  });

  it.each([
    ['upcoming', 'Upcoming', ['Rock Night', 'Jazz Evening']],
    ['past', 'Past', ['Old Fest']],
    ['cancelled', 'Cancelled', ['Cancelled Gig']],
  ])('opens /bookings?tab=%s on that tab and asks the API for it', async (tab, label, shown) => {
    const { api } = await openBookings(`/bookings?tab=${tab}`);

    expect(await screen.findByRole('tab', { name: label, selected: true })).toBeVisible();
    expect(await namesOnPage()).toEqual(shown);
    expect(api.tabs).toContain(tab);
    expect(api.tabs).not.toContain('all');
  });

  it('falls back to All for an unknown tab', async () => {
    const { api } = await openBookings('/bookings?tab=nonsense');

    expect(await screen.findByRole('tab', { name: 'All', selected: true })).toBeVisible();
    expect(await namesOnPage()).toHaveLength(4);
    expect(api.tabs).toContain('all');
    expect(api.tabs).not.toContain('nonsense');
  });

  it('writes the tab to the URL when one is pressed, and leaves "all" out of it', async () => {
    const { user, url } = await openBookings();
    await screen.findByRole('list', { name: 'Bookings' });

    await user.click(screen.getByRole('tab', { name: 'Past' }));
    await waitFor(() => expect(url()).toBe('/bookings?tab=past'));
    expect(await namesOnPage()).toEqual(['Old Fest']);

    await user.click(screen.getByRole('tab', { name: 'All' }));
    await waitFor(() => expect(url()).toBe('/bookings'));
    expect(await namesOnPage()).toHaveLength(4);
  });

  it('puts every tab on the history, so Back returns to the last one', async () => {
    const { user, url, router } = await openBookings();
    await screen.findByRole('list', { name: 'Bookings' });

    await user.click(screen.getByRole('tab', { name: 'Past' }));
    await user.click(screen.getByRole('tab', { name: 'Upcoming' }));
    await waitFor(() => expect(url()).toBe('/bookings?tab=upcoming'));

    await act(() => router.navigate(-1));

    await waitFor(() => expect(url()).toBe('/bookings?tab=past'));
    expect(await screen.findByRole('tab', { name: 'Past', selected: true })).toBeVisible();
    expect(await namesOnPage()).toEqual(['Old Fest']);
  });
});

describe('My bookings: a card', () => {
  it('lists the newest booking first, whatever the event dates are', async () => {
    await openBookings();

    expect(await namesOnPage()).toEqual([
      'Rock Night',
      'Jazz Evening',
      'Cancelled Gig',
      'Old Fest',
    ]);
  });

  it('shows the event, its date and venue, and what was paid', async () => {
    await openBookings();

    const card = await cardFor('Rock Night');
    expect(card.getByRole('link', { name: 'Rock Night' })).toHaveAttribute('href', '/events/evt-1');
    expect(card.getByText('Friday, 6 March 2099 at 6:30 PM')).toBeVisible();
    expect(card.getByText('Palace Grounds')).toBeVisible();
    expect(card.getByText('2 tickets · ₹1,000 · booked 11 Dec')).toBeVisible();
    expect(
      (await cardFor('Jazz Evening')).getByText('1 ticket · ₹800 · booked 10 Dec'),
    ).toBeVisible();
  });

  it('shows "Free" for a free event', async () => {
    const free = makeBooking({
      id: 'b-free',
      tickets: 1,
      totalPrice: 0,
      event: event('evt-5', 'City Marathon', FUTURE),
    });
    await openBookings('/bookings', [free]);

    expect(
      (await cardFor('City Marathon')).getByText('1 ticket · Free · booked 12 Dec'),
    ).toBeVisible();
  });

  it('still shows what was paid on a cancelled booking (E11)', async () => {
    await openBookings();

    expect(
      (await cardFor('Cancelled Gig')).getByText('3 tickets · ₹1,500 · booked 6 Dec'),
    ).toBeVisible();
  });

  it('badges: Confirmed, Cancelled on the date, and Ended for a confirmed booking that started', async () => {
    await openBookings();

    expect((await cardFor('Rock Night')).getByText('Confirmed')).toBeVisible();
    expect((await cardFor('Jazz Evening')).getByText('Confirmed')).toBeVisible();
    const cancelled = await cardFor('Cancelled Gig');
    expect(cancelled.getByText('Cancelled on 12 Dec')).toBeVisible();
    expect(cancelled.queryByText('Confirmed')).not.toBeInTheDocument();
    const ended = await cardFor('Old Fest');
    expect(ended.getByText('Ended')).toBeVisible();
    expect(ended.queryByText('Confirmed')).not.toBeInTheDocument();
  });

  it('has Cancel only on confirmed bookings of events that have not started', async () => {
    await openBookings();

    expect(cancelButton(await cardFor('Rock Night'))).toBeVisible();
    expect(cancelButton(await cardFor('Jazz Evening'))).toBeVisible();
    expect((await cardFor('Cancelled Gig')).queryByRole('button')).not.toBeInTheDocument();
    expect((await cardFor('Old Fest')).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('My bookings: cancelling', () => {
  it('asks first, with a warning, and sends nothing yet', async () => {
    const { api, popup } = await askToCancel();

    expect(popup.getByText(/Rock Night/)).toBeVisible();
    expect(popup.getByRole('button', { name: 'Yes, cancel it' })).toBeVisible();
    expect(api.cancels).toEqual([]);
  });

  it('does nothing when the popup is closed', async () => {
    const { api, user } = await askToCancel();

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Cancel this booking?' }),
      ).not.toBeInTheDocument(),
    );
    expect(api.cancels).toEqual([]);
    const card = await cardFor('Rock Night');
    expect(card.getByText('Confirmed')).toBeVisible();
    expect(cancelButton(card)).toBeEnabled();
    expect(screen.queryByText('Booking cancelled')).not.toBeInTheDocument();
  });

  it('sends the cancel for that booking only, once, and says so in a toast', async () => {
    const { api, user, popup } = await askToCancel('Jazz Evening');

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));

    expect(await screen.findByText('Booking cancelled')).toBeVisible();
    expect(api.cancels).toEqual(['b-jazz']);
  });

  it('says in the toast that a confirmation has been emailed (backend/background-jobs §9)', async () => {
    const { user, popup } = await askToCancel('Jazz Evening');

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));

    expect(await screen.findByText("We've emailed you a confirmation.")).toBeVisible();
  });

  it('turns the card to Cancelled at once, without waiting for the list to reload', async () => {
    const { api, user, popup } = await askToCancel();
    const release = api.hold(); // the reloaded list will not arrive until we say so

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));

    const card = await cardFor('Rock Night');
    expect(await card.findByText('Cancelled on 12 Dec')).toBeVisible();
    expect(card.queryByText('Confirmed')).not.toBeInTheDocument();
    expect(card.queryByRole('button')).not.toBeInTheDocument();
    release();
  });

  it('leaves the other cards as they were', async () => {
    const { user, popup } = await askToCancel();

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));
    await screen.findByText('Booking cancelled');

    const other = await cardFor('Jazz Evening');
    expect(other.getByText('Confirmed')).toBeVisible();
    expect(cancelButton(other)).toBeVisible();
    expect(await namesOnPage()).toEqual([
      'Rock Night',
      'Jazz Evening',
      'Cancelled Gig',
      'Old Fest',
    ]);
  });

  it('drops the card from Upcoming once the list reloads, and shows it under Cancelled', async () => {
    const { user } = await openBookings('/bookings?tab=upcoming');
    await user.click(cancelButton(await cardFor('Rock Night')));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Cancel this booking?' })).getByRole(
        'button',
        {
          name: 'Yes, cancel it',
        },
      ),
    );

    await waitFor(async () => expect(await namesOnPage()).toEqual(['Jazz Evening']));

    await user.click(screen.getByRole('tab', { name: 'Cancelled' }));
    await waitFor(async () => expect(await namesOnPage()).toEqual(['Rock Night', 'Cancelled Gig']));
  });

  it("marks the event lists, that event's page and the other tabs as old, so they reload", async () => {
    queryClient.setQueryData(['events', 'list', { page: 1 }], { items: [], meta: {} });
    queryClient.setQueryData(['events', 'detail', 'evt-1'], makeEvent());
    queryClient.setQueryData(['events', 'detail', 'evt-2'], makeEvent({ id: 'evt-2' }));
    queryClient.setQueryData(['bookings', 'list', 'past'], []);
    const { user, popup } = await askToCancel();

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));
    await screen.findByText('Booking cancelled');

    await waitFor(() =>
      expect(queryClient.getQueryState(['events', 'detail', 'evt-1'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['events', 'list', { page: 1 }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['bookings', 'list', 'past'])?.isInvalidated).toBe(true);
    // Another event's page is not touched.
    expect(queryClient.getQueryState(['events', 'detail', 'evt-2'])?.isInvalidated).toBe(false);
  });

  it('gives the seats back on the event page', async () => {
    const eventApi = fakeEventApi(makeEvent({ startsAt: FUTURE })); // 48 seats left
    const { user, router } = await openBookings('/events/evt-1', [rock], {
      onCancel: () => {
        eventApi.event = { ...eventApi.event, seatsAvailable: 50 }; // its 2 seats come back
      },
    });
    expect((await screen.findAllByText('48 seats left')).length).toBeGreaterThan(0);

    await act(() => router.navigate('/bookings'));
    await user.click(cancelButton(await cardFor('Rock Night')));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Cancel this booking?' })).getByRole(
        'button',
        {
          name: 'Yes, cancel it',
        },
      ),
    );
    await screen.findByText('Booking cancelled');
    await act(() => router.navigate('/events/evt-1'));

    expect((await screen.findAllByText('50 seats left')).length).toBeGreaterThan(0);
  });
});

describe('My bookings: when cancelling fails', () => {
  it.each([
    [409, 'Booking is already cancelled'],
    [409, 'This event has already started'],
    [404, 'Booking not found'],
  ])(
    '%i: shows "Could not cancel" with the server\'s message and reloads the list',
    async (status, message) => {
      const { api, user, popup } = await askToCancel('Rock Night', {
        cancel: () => failReply(status, { message }),
      });
      const before = api.tabs.length;
      queryClient.setQueryData(['bookings', 'list', 'past'], []);

      await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));

      const error = within(await screen.findByRole('dialog', { name: 'Could not cancel' }));
      expect(error.getByText(message)).toBeVisible();
      await waitFor(() => expect(api.tabs.length).toBeGreaterThan(before));
      expect(queryClient.getQueryState(['bookings', 'list', 'past'])?.isInvalidated).toBe(true);
      expect(screen.queryByText('Booking cancelled')).not.toBeInTheDocument();
    },
  );

  it('shows the truth after "already cancelled": the card is Cancelled once the list reloads', async () => {
    const { api, user, popup } = await askToCancel('Rock Night');
    // Meanwhile, in another tab, the same booking was cancelled.
    api.bookings = api.bookings.map((item) =>
      item.id === 'b-rock'
        ? { ...item, status: 'CANCELLED', cancelledAt: '2026-12-12T08:00:00.000Z' }
        : item,
    );

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Could not cancel' })).getByRole('button', {
        name: 'OK',
      }),
    );

    const card = await cardFor('Rock Night');
    expect(await card.findByText('Cancelled on 12 Dec')).toBeVisible();
  });

  it('keeps the card as it was when the server is down, and says so', async () => {
    const { user, popup } = await askToCancel('Rock Night', {
      cancel: () => failReply(500, { message: 'boom' }),
    });

    await user.click(popup.getByRole('button', { name: 'Yes, cancel it' }));

    const error = within(await screen.findByRole('dialog', { name: 'Could not cancel' }));
    expect(error.getByText('Something went wrong. Please try again.')).toBeVisible();
    await user.click(error.getByRole('button', { name: 'OK' })); // the page is hidden behind a popup
    expect((await cardFor('Rock Night')).getByText('Confirmed')).toBeVisible();
  });
});

describe('My bookings: the four states', () => {
  it('shows placeholders while loading, then the bookings', async () => {
    await openBookings('/bookings', everything, {
      list: async () => {
        await delay(100);
        return pageReply(everything);
      },
    });

    expect(await screen.findByRole('status', { name: 'Loading bookings' })).toBeVisible();
    expect(await cardList()).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Loading bookings' })).not.toBeInTheDocument();
  });

  it.each([
    ['', 'No bookings yet'],
    ['?tab=upcoming', 'No upcoming bookings'],
    ['?tab=past', 'No past bookings'],
    ['?tab=cancelled', 'No cancelled bookings'],
  ])('is empty on /bookings%s: "%s"', async (query, text) => {
    await openBookings(`/bookings${query}`, []);

    expect(await screen.findByRole('heading', { name: text })).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Bookings' })).not.toBeInTheDocument();
  });

  it('offers "Browse events" when there are no bookings at all, and only then', async () => {
    const { user, url } = await openBookings('/bookings', []);

    await user.click(await screen.findByRole('link', { name: 'Browse events' }));
    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('has no "Browse events" on the other tabs', async () => {
    await openBookings('/bookings?tab=past', []);

    await screen.findByRole('heading', { name: 'No past bookings' });
    expect(screen.queryByRole('link', { name: 'Browse events' })).not.toBeInTheDocument();
  });

  it('keeps the tabs on screen when a tab is empty', async () => {
    await openBookings('/bookings?tab=cancelled', [rock]);

    await screen.findByRole('heading', { name: 'No cancelled bookings' });
    expect(screen.getByRole('tab', { name: 'All' })).toBeVisible();
  });

  it('shows an error with Try again, and the bookings once it works', async () => {
    let calls = 0;
    const { user } = await openBookings('/bookings', everything, {
      list: () => {
        calls += 1;
        return calls === 1 ? failReply(500, { message: 'boom' }) : pageReply(everything);
      },
    });

    const alert = within(await screen.findByRole('alert'));
    expect(alert.getByText('Something went wrong. Please try again.')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'All' })).toBeVisible();

    await user.click(alert.getByRole('button', { name: 'Try again' }));

    expect(await namesOnPage()).toHaveLength(4);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('loads each tab on its own: a failing tab does not hide the others', async () => {
    const { user } = await openBookings('/bookings?tab=past', everything, {
      list: (tab) => (tab === 'past' ? failReply(500, { message: 'boom' }) : pageReply([rock])),
    });
    await screen.findByRole('alert');

    await user.click(screen.getByRole('tab', { name: 'Upcoming' }));

    expect(await namesOnPage()).toEqual(['Rock Night']);
  });
});

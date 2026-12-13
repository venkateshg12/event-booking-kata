import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { queryClient } from '@/lib/queryClient';
import { failReply, okReply } from '@/test/envelope';
import { makeBooking } from '@/test/factories/booking';
import { makeEvent } from '@/test/factories/event';
import { makeUser } from '@/test/factories/user';
import { fakeEventApi } from '@/test/fakeEventApi';
import { renderApp } from '@/test/renderApp';

const rock = makeEvent(); // ₹500, 48 seats
const asha = makeUser();

// Opens the event page as a logged-in user with the booking dialog open
// (?book=1). `options` lets a test answer the booking itself.
async function openDialog(event = rock, options?: Parameters<typeof fakeEventApi>[1]) {
  const api = fakeEventApi(event, options);
  const result = renderApp({ route: `/events/${event.id}?book=1`, signedIn: asha });
  const dialog = within(await screen.findByRole('dialog', { name: event.name }));
  return { ...result, api, dialog };
}

const tickets = (dialog: ReturnType<typeof within>) =>
  within(dialog.getByRole('group', { name: 'Tickets' }));
const summary = (dialog: ReturnType<typeof within>) =>
  within(dialog.getByRole('group', { name: 'Price summary' }));

describe('BookingDialog: what it shows', () => {
  it('shows the event, 1 ticket to start with, and what it costs', async () => {
    const { dialog } = await openDialog();

    expect(dialog.getByText('Saturday, 6 March 2027 at 6:30 PM')).toBeVisible();
    expect(dialog.getByText(/Palace Grounds/)).toBeVisible();
    expect(tickets(dialog).getByText('1')).toBeVisible();
    expect(summary(dialog).getByText('1 × ₹500')).toBeVisible();
    expect(dialog.getByRole('button', { name: 'Book 1 ticket' })).toBeEnabled();
  });

  it('changes the count and the total with the stepper', async () => {
    const { dialog, user } = await openDialog();

    await user.click(dialog.getByRole('button', { name: 'More tickets' }));
    await user.click(dialog.getByRole('button', { name: 'More tickets' }));

    expect(tickets(dialog).getByText('3')).toBeVisible();
    expect(summary(dialog).getByText('3 × ₹500')).toBeVisible();
    expect(summary(dialog).getAllByText('₹1,500')).toHaveLength(2); // the line, and the total
    expect(dialog.getByRole('button', { name: 'Book 3 tickets' })).toBeVisible();

    await user.click(dialog.getByRole('button', { name: 'Fewer tickets' }));
    expect(tickets(dialog).getByText('2')).toBeVisible();
  });

  it('cannot go below 1', async () => {
    const { dialog } = await openDialog();

    expect(dialog.getByRole('button', { name: 'Fewer tickets' })).toBeDisabled();
  });

  it('stops at 7 and says why (B1)', async () => {
    const { dialog, user } = await openDialog();
    expect(dialog.getByText('Up to 7 per booking')).toBeVisible();

    for (let count = 1; count < 7; count++) {
      await user.click(dialog.getByRole('button', { name: 'More tickets' }));
    }

    expect(tickets(dialog).getByText('7')).toBeVisible();
    expect(dialog.getByRole('button', { name: 'More tickets' })).toBeDisabled();
  });

  it.each([
    [3, 'Only 3 seats left'],
    [1, 'Only 1 seat left'],
  ])('with %i seats left, stops there and says "%s"', async (seats, hint) => {
    const { dialog, user } = await openDialog(makeEvent({ seatsAvailable: seats }));
    expect(dialog.getByText(hint)).toBeVisible();

    for (let count = 1; count < seats; count++) {
      await user.click(dialog.getByRole('button', { name: 'More tickets' }));
    }

    expect(tickets(dialog).getByText(String(seats))).toBeVisible();
    expect(dialog.getByRole('button', { name: 'More tickets' })).toBeDisabled();
  });

  it('shows "Free" and "Book for free" for a free event', async () => {
    const { dialog, user } = await openDialog(makeEvent({ price: 0 }));
    await user.click(dialog.getByRole('button', { name: 'More tickets' }));

    expect(summary(dialog).getAllByText('Free').length).toBeGreaterThan(0);
    expect(dialog.getByRole('button', { name: 'Book for free' })).toBeVisible();
  });

  it('reloads the event when it opens, so the limit uses the latest seats', async () => {
    const api = fakeEventApi(rock);
    const { user } = renderApp({ route: '/events/evt-1', signedIn: asha });
    await screen.findAllByText('48 seats left');
    api.event = { ...rock, seatsAvailable: 3 }; // someone else booked since the page loaded

    await user.click(screen.getByRole('button', { name: 'Book Rock Night' }));

    const dialog = within(await screen.findByRole('dialog', { name: 'Rock Night' }));
    expect(await dialog.findByText('Only 3 seats left')).toBeVisible();
  });

  it('says so, instead of showing the stepper, when the event has just sold out', async () => {
    const api = fakeEventApi(rock);
    const { user } = renderApp({ route: '/events/evt-1', signedIn: asha });
    await screen.findAllByText('48 seats left');
    api.event = { ...rock, seatsAvailable: 0 };

    await user.click(screen.getByRole('button', { name: 'Book Rock Night' }));

    const dialog = within(await screen.findByRole('dialog', { name: 'Rock Night' }));
    expect(await dialog.findByText('This event is sold out')).toBeVisible();
    expect(dialog.queryByRole('group', { name: 'Tickets' })).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /^book/i })).not.toBeInTheDocument();
  });
});

describe('BookingDialog: from a card', () => {
  it('opens for a logged-in user without leaving the list', async () => {
    fakeEventApi(rock);
    const { user, url } = renderApp({ route: '/events', signedIn: asha });

    await user.click(await screen.findByRole('button', { name: 'Book Rock Night' }));

    expect(await screen.findByRole('dialog', { name: 'Rock Night' })).toBeVisible();
    expect(url()).toBe('/events');
  });

  it('turns the list into the new seat counts after a booking', async () => {
    fakeEventApi(rock);
    const { user } = renderApp({ route: '/events', signedIn: asha });
    await user.click(await screen.findByRole('button', { name: 'Book Rock Night' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Rock Night' }));
    await user.click(dialog.getByRole('button', { name: 'More tickets' }));

    await user.click(dialog.getByRole('button', { name: 'Book 2 tickets' }));

    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    expect(await screen.findByText('46 seats left')).toBeVisible(); // the list reloaded
  });
});

describe('BookingDialog: booking', () => {
  // Books `count` tickets in the open dialog.
  const book = async (count = 2, event = rock) => {
    const opened = await openDialog(event);
    for (let n = 1; n < count; n++) {
      await opened.user.click(opened.dialog.getByRole('button', { name: 'More tickets' }));
    }
    const label =
      event.price === 0 ? 'Book for free' : `Book ${count} ticket${count === 1 ? '' : 's'}`;
    await opened.user.click(opened.dialog.getByRole('button', { name: label }));
    return opened;
  };

  it('sends the event and the number of tickets', async () => {
    const { api } = await book(2);

    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    expect(api.bookings).toEqual([{ tickets: 2 }]); // the event is in the URL
  });

  it('closes the dialog and shows "Booking confirmed" with what was booked', async () => {
    await book(2);

    const popup = within(await screen.findByRole('dialog', { name: 'Booking confirmed' }));
    expect(popup.getByText('2 tickets for Rock Night · ₹1,000')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Rock Night' })).not.toBeInTheDocument();
  });

  it('says "1 ticket" for one, and "Free" for a free event', async () => {
    await book(1, makeEvent({ price: 0, name: 'City Marathon' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Booking confirmed' }));
    expect(popup.getByText('1 ticket for City Marathon · Free')).toBeVisible();
  });

  it('says the details have been emailed (backend/background-jobs §9)', async () => {
    await book(2);

    const popup = within(await screen.findByRole('dialog', { name: 'Booking confirmed' }));
    expect(popup.getByText("We've emailed you the details.")).toBeVisible();
  });

  it('"View my bookings" goes to My bookings', async () => {
    const { user, url } = await book(2);

    const popup = within(await screen.findByRole('dialog', { name: 'Booking confirmed' }));
    await user.click(popup.getByRole('button', { name: 'View my bookings' }));

    await waitFor(() => expect(url()).toBe('/bookings'));
    expect(await screen.findByRole('heading', { level: 1, name: 'My bookings' })).toBeVisible();
  });

  it('reloads the event: the page shows the seats that are left', async () => {
    const { api } = await book(2);

    await screen.findByRole('dialog', { name: 'Booking confirmed' });

    expect((await screen.findAllByText('46 seats left')).length).toBeGreaterThan(0);
    expect(api.detailGets).toBeGreaterThan(1);
  });

  it('marks the cached event lists and My bookings as old, so they reload when shown', async () => {
    queryClient.setQueryData(['bookings', 'list', 'all'], []);
    queryClient.setQueryData(['events', 'list', { page: 1 }], { items: [rock], meta: {} });

    await book(2);
    await screen.findByRole('dialog', { name: 'Booking confirmed' });

    await waitFor(() =>
      expect(queryClient.getQueryState(['bookings', 'list', 'all'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['events', 'list', { page: 1 }])?.isInvalidated).toBe(true);
  });

  it('cannot be closed while sending, and says it is busy', async () => {
    const { api, user, dialog } = await openDialog(rock, {
      book: async () => {
        await delay(200);
        return okReply(makeBooking(), { status: 201 });
      },
    });
    expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();

    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));
    await user.keyboard('{Escape}');

    expect(screen.getByRole('dialog', { name: 'Rock Night' })).toBeVisible();
    expect(dialog.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Booking…' })).toBeDisabled();
    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    expect(api.bookings).toHaveLength(1); // sent once
  });
});

describe('BookingDialog: one booking per click', () => {
  const slowBooking = {
    book: async () => {
      await delay(100);
      return okReply(makeBooking(), { status: 201 });
    },
  };

  it('a double click sends one booking', async () => {
    const { api, dialog } = await openDialog(rock, slowBooking);
    const button = dialog.getByRole('button', { name: 'Book 1 ticket' });

    // Two clicks before React has drawn the busy button.
    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    expect(api.bookings).toHaveLength(1);
  });

  it('sends an Idempotency-Key with the booking', async () => {
    const { api, user, dialog } = await openDialog();

    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));

    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    expect(api.keys).toHaveLength(1);
    expect(api.keys[0]).toMatch(/^[\x21-\x7e]{1,255}$/);
  });

  // Fails the first booking without a reply (the network dropped), then
  // books again from the page; returns the keys of both tries.
  const retryAfterNetworkFailure = async (change?: 'more tickets') => {
    let tries = 0;
    const { api, user, dialog } = await openDialog(rock, {
      book: () => (++tries === 1 ? HttpResponse.error() : okReply(makeBooking(), { status: 201 })),
    });
    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));
    const popup = within(await screen.findByRole('dialog', { name: 'Could not book' }));
    await user.click(popup.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Book Rock Night' }));
    const again = within(await screen.findByRole('dialog', { name: 'Rock Night' }));
    if (change) await user.click(again.getByRole('button', { name: 'More tickets' }));
    await user.click(again.getByRole('button', { name: /^Book \d tickets?$/ }));
    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    return api.keys;
  };

  it('sends the same key again after the network failed, so the retry cannot book twice', async () => {
    const keys = await retryAfterNetworkFailure();

    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it('sends a new key when the ticket count changed since the failed try', async () => {
    const keys = await retryAfterNetworkFailure('more tickets');

    expect(keys).toHaveLength(2);
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('sends a new key for the next booking after one succeeded', async () => {
    const { api, user, dialog } = await openDialog();
    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));
    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Book Rock Night' }));
    const again = within(await screen.findByRole('dialog', { name: 'Rock Night' }));
    await user.click(again.getByRole('button', { name: 'Book 1 ticket' }));
    await waitFor(() => expect(api.keys).toHaveLength(2));

    expect(api.keys[1]).toBeTruthy();
    expect(api.keys[1]).not.toBe(api.keys[0]);
  });
});

describe('BookingDialog: when it fails', () => {
  const fail409 = (message: string) => ({ book: () => failReply(409, { message }) });

  it.each([
    ['not enough seats', 'Not enough seats left'],
    ['the event has started', 'This event has already started'],
  ])(
    '409 (%s): shows "Could not book" with the server\'s message, and reloads the event',
    async (_case, message) => {
      const { api, user, dialog } = await openDialog(rock, fail409(message));
      api.event = { ...rock, seatsAvailable: 2 }; // someone else took the seats
      const before = api.detailGets;

      await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));

      const popup = within(await screen.findByRole('dialog', { name: 'Could not book' }));
      expect(popup.getByText(message)).toBeVisible();
      await waitFor(() => expect(api.detailGets).toBeGreaterThan(before));
      expect((await screen.findAllByText('Only 2 left')).length).toBeGreaterThan(0);
    },
  );

  it('closes the booking dialog, leaving only the popup', async () => {
    const { user, dialog } = await openDialog(rock, fail409('Not enough seats left'));

    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));

    await screen.findByRole('dialog', { name: 'Could not book' });
    expect(screen.queryByRole('dialog', { name: 'Rock Night' })).not.toBeInTheDocument();
  });

  it('other errors show the same popup with a plain message', async () => {
    const { user, dialog } = await openDialog(rock, {
      book: () => failReply(500, { message: 'boom' }),
    });

    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Could not book' }));
    expect(popup.getByText('Something went wrong. Please try again.')).toBeVisible();
  });

  it('after the popup is closed, the page is usable and shows the real seats', async () => {
    const { api, user, dialog } = await openDialog(rock, fail409('Not enough seats left'));
    api.event = { ...rock, seatsAvailable: 2 };
    await user.click(dialog.getByRole('button', { name: 'Book 1 ticket' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Could not book' }));
    await user.click(popup.getByRole('button', { name: 'OK' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Book Rock Night' })).toBeEnabled();
    expect((await screen.findAllByText('Only 2 left')).length).toBeGreaterThan(0);
  });
});

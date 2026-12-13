import type { PublicBooking } from '@event-booking/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { failReply, pageReply } from '@/test/envelope';
import { makeBooking } from '@/test/factories/booking';
import { makeUser } from '@/test/factories/user';
import { fakeBookingApi } from '@/test/fakeBookingApi';
import { renderApp } from '@/test/renderApp';

// B10: 10 a page, with Load more.
const asha = makeUser();

// Booking n is for "Event n"; 1 is the newest.
const booking = (n: number): PublicBooking =>
  makeBooking({
    id: `b-${String(n).padStart(2, '0')}`,
    bookedAt: new Date(Date.UTC(2026, 11, 10) - n * 60_000).toISOString(),
    event: {
      id: `evt-${n}`,
      code: `EVT-${n}`,
      name: `Event ${n}`,
      venue: 'Palace Grounds',
      startsAt: '2099-03-06T13:00:00.000Z',
    },
  });
const bookings = (count: number) => Array.from({ length: count }, (_, i) => booking(i + 1));
const names = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `Event ${from + i}`);

async function open(
  initial: PublicBooking[],
  route = '/bookings',
  options?: Parameters<typeof fakeBookingApi>[1],
) {
  const api = fakeBookingApi(initial, options);
  const result = renderApp({ route, signedIn: asha });
  await screen.findByRole('list', { name: 'Bookings' });
  return { ...result, api };
}

const onPage = () =>
  within(screen.getByRole('list', { name: 'Bookings' }))
    .getAllByRole('listitem')
    .map((card) => within(card).getAllByRole('link')[0]!.textContent);
const loadMore = () => screen.getByRole('button', { name: 'Load more' });
const noLoadMore = () => screen.queryByRole('button', { name: 'Load more' });

describe('My bookings: in pages', () => {
  it('shows 10, then more on request, until all are there', async () => {
    const { user, api } = await open(bookings(23));

    expect(onPage()).toEqual(names(1, 10));
    expect(screen.getByText('Showing 10 of 23')).toBeVisible();

    await user.click(loadMore());
    await waitFor(() => expect(onPage()).toEqual(names(1, 20)));
    expect(screen.getByText('Showing 20 of 23')).toBeVisible();

    await user.click(loadMore());
    await waitFor(() => expect(onPage()).toEqual(names(1, 23)));
    expect(screen.getByText('Showing 23 of 23')).toBeVisible();
    expect(noLoadMore()).not.toBeInTheDocument();
    expect(api.pages).toEqual([1, 2, 3]);
  });

  it('shows no count and no button when one page holds them all', async () => {
    await open(bookings(10));

    expect(onPage()).toHaveLength(10);
    expect(noLoadMore()).not.toBeInTheDocument();
    expect(screen.queryByText(/^Showing /)).not.toBeInTheDocument();
  });

  it('never repeats a booking made elsewhere in the meantime, and shows it', async () => {
    const { user, api } = await open(bookings(15));

    api.bookings = [booking(0), ...api.bookings];
    await user.click(loadMore());

    await waitFor(() => expect(onPage()).toEqual(names(0, 15)));
  });

  it('never misses a booking that moved up after one was cancelled elsewhere', async () => {
    const { user, api } = await open(bookings(15), '/bookings?tab=upcoming');

    api.bookings = api.bookings.map((item) =>
      item.id === 'b-03' ? { ...item, status: 'CANCELLED' as const } : item,
    );
    await user.click(loadMore());

    await waitFor(() => expect(onPage()).toEqual([...names(1, 2), ...names(4, 15)]));
    expect(screen.getByText('Showing 14 of 14')).toBeVisible();
  });

  it('keeps each booking once after cancelling one here', async () => {
    const { user } = await open(bookings(23), '/bookings?tab=upcoming');
    await user.click(loadMore());
    await waitFor(() => expect(onPage()).toHaveLength(20));

    const card = within(screen.getByRole('list', { name: 'Bookings' })).getAllByRole(
      'listitem',
    )[0]!;
    await user.click(within(card).getByRole('button', { name: /^Cancel/ }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Cancel this booking?' })).getByRole(
        'button',
        { name: 'Yes, cancel it' },
      ),
    );

    await waitFor(() => expect(onPage()).toEqual(names(2, 21)));
    await user.click(loadMore());
    await waitFor(() => expect(onPage()).toEqual(names(2, 23)));
  });

  it('turns a cancelled card on the second page to Cancelled, on All', async () => {
    const { user } = await open(bookings(15));
    await user.click(loadMore());
    await waitFor(() => expect(onPage()).toHaveLength(15));
    const card = () =>
      within(screen.getByRole('list', { name: 'Bookings' })).getAllByRole('listitem')[12]!;

    await user.click(within(card()).getByRole('button', { name: /^Cancel/ }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Cancel this booking?' })).getByRole(
        'button',
        { name: 'Yes, cancel it' },
      ),
    );

    await waitFor(() => expect(within(card()).getByText(/^Cancelled on /)).toBeVisible());
    expect(onPage()).toEqual(names(1, 15));
  });

  it('keeps the list when loading more fails, and can try again', async () => {
    const all = bookings(15);
    let secondPageCalls = 0;
    const { user } = await open(all, '/bookings', {
      list: (_tab, page) => {
        const meta = { page, pageSize: 10, total: 15, totalPages: 2 };
        if (page === 1) return pageReply(all.slice(0, 10), meta);
        secondPageCalls += 1;
        return secondPageCalls === 1
          ? failReply(500, { message: 'boom' })
          : pageReply(all.slice(10), meta);
      },
    });

    await user.click(loadMore());

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load more bookings.");
    expect(onPage()).toEqual(names(1, 10));

    await user.click(loadMore());
    await waitFor(() => expect(onPage()).toEqual(names(1, 15)));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

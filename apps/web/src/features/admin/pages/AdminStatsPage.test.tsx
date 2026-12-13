import { act, screen, waitFor, within } from '@testing-library/react';
import { delay, http } from 'msw';
import { describe, expect, it } from 'vitest';

import { admin, hamlet, marathon, rock } from '@/test/admin';
import { failReply, okReply, pageReply } from '@/test/envelope';
import { makeAdminEvent } from '@/test/factories/adminEvent';
import { makeBooking } from '@/test/factories/booking';
import { makeUser } from '@/test/factories/user';
import { fakeAdminApi } from '@/test/fakeAdminApi';
import { fakeBookingApi } from '@/test/fakeBookingApi';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

// X6, E15. The fake's sales: Rock 52 of 100 (₹26,000), Marathon 44 of 50
// (free), Hamlet 100 of 100 (₹75,000).
const openStats = async (
  events = [rock, marathon, hamlet],
  options: Parameters<typeof fakeAdminApi>[1] = {},
  route = '/admin/stats',
) => {
  const api = fakeAdminApi(events, options);
  const result = renderApp({ route, signedIn: admin });
  await screen.findByRole('heading', { level: 1, name: 'Stats' });
  return { ...result, api };
};

const table = () => screen.findByRole('table', { name: 'Stats by event' });
const rowFor = async (name: string) => {
  const row = within(await table())
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(name));
  if (!row) throw new Error(`No row for ${name}`);
  return within(row);
};

// One tile: its label and its number.
const tile = async (label: string) =>
  (await screen.findByText(label, { selector: 'dt' })).parentElement!;
const expectTile = async (label: string, value: string) =>
  waitFor(async () =>
    expect((await tile(label)).querySelector('dd')).toHaveTextContent(value, {
      normalizeWhitespace: true,
    }),
  );
const tileValue = async (label: string) => (await tile(label)).querySelector('dd')!.textContent;

describe('AdminStatsPage: the totals', () => {
  it('shows upcoming events, tickets sold, revenue and the average fill', async () => {
    await openStats();

    await expectTile('Upcoming events', '3');
    expect(await tileValue('Upcoming events')).toBe('3');
    expect(await tileValue('Tickets sold')).toBe('196');
    expect(await tileValue('Revenue')).toBe('₹1,01,000');
    expect(await tileValue('Average fill')).toBe('80%');
  });

  it('shows zeros when there are no events, never NaN', async () => {
    await openStats([]);

    await expectTile('Upcoming events', '0');
    expect(await tileValue('Tickets sold')).toBe('0');
    expect(await tileValue('Revenue')).toBe('₹0');
    expect(await tileValue('Average fill')).toBe('0%');
    expect(await screen.findByRole('heading', { name: 'No upcoming events' })).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('NaN');
  });
});

describe('AdminStatsPage: the table', () => {
  it('has the columns Event, Starts, Sold / Total, Fill, Revenue and Bookings', async () => {
    await openStats();

    const headers = within(await table())
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual(['Event', 'Starts', 'Sold / Total', 'Fill', 'Revenue', 'Bookings']);
  });

  it("shows each event's sales, with the fill as a bar and in words", async () => {
    await openStats();

    const row = await rowFor('Rock Night');
    expect(row.getByText('6 Mar, 6:30 PM')).toBeVisible();
    expect(row.getByText('52 / 100')).toBeVisible();
    expect(row.getByText('52%')).toBeVisible();
    expect(row.getByRole('progressbar', { name: 'Rock Night fill' })).toHaveAttribute(
      'aria-valuenow',
      '52',
    );
    expect(row.getByText('₹26,000')).toBeVisible();
    expect(row.getByText('20')).toBeVisible();
    expect((await rowFor('City Marathon')).getByText('88%')).toBeVisible();
    expect((await rowFor('Hamlet')).getByText('100%')).toBeVisible();
  });

  // 0.29 × 100 is 28.999999999999996 in a computer, and 199 of 200 is not full.
  it.each([
    [29, 71, '29%'],
    [199, 1, '99%'],
    [0, 0, '0%'],
  ])('%i sold with %i free reads %s', async (ticketsSold, seatsAvailable, percent) => {
    await openStats([{ ...rock, seatsAvailable }], {
      sales: { 'evt-1': { ticketsSold, revenue: 0, confirmedBookings: 1 } },
      stats: () => okReply({ upcomingEvents: 1, ticketsSold, revenue: 0, averageFill: 0 }),
    });

    expect((await rowFor('Rock Night')).getByText(percent)).toBeVisible();
  });

  it('is paged, 12 a page, in the URL', async () => {
    const { user, url, api } = await openStats([rock], { meta: { totalPages: 3, total: 30 } });
    await table();
    expect(api.lists[0]).toEqual({ path: '/api/admin/events', params: { page: '1' } });

    await user.click(screen.getByRole('link', { name: /next/i }));

    await waitFor(() => expect(url()).toBe('/admin/stats?page=2'));
    await waitFor(() =>
      expect(api.lists).toContainEqual({ path: '/api/admin/events', params: { page: '2' } }),
    );
  });

  it('shows placeholders while loading, and an error with Try again', async () => {
    fakeAdminApi([rock]);
    let calls = 0;
    server.use(
      http.get('/api/admin/events', async () => {
        calls += 1;
        await delay(50);
        return calls === 1
          ? failReply(500, { message: 'boom' })
          : pageReply([makeAdminEvent(rock)]);
      }),
    );
    const { user } = renderApp({ route: '/admin/stats', signedIn: admin });

    expect(await screen.findByRole('status', { name: 'Loading stats' })).toBeVisible();
    const alert = within(await screen.findByRole('alert'));
    expect(alert.getByText("Couldn't load stats")).toBeVisible();

    await user.click(alert.getByRole('button', { name: 'Try again' }));

    expect(await table()).toBeVisible();
  });
});

// The admin's numbers are kept for 30 seconds like everything else, so each
// change has to say they are old.
describe('AdminStatsPage: never old after a change', () => {
  it('shows the new sale after booking a ticket', async () => {
    const api = fakeAdminApi([rock]);
    server.use(
      http.post('/api/events/:id/book', () => {
        api.events = [{ ...rock, seatsAvailable: 47 }];
        api.sales['evt-1'] = { ticketsSold: 53, revenue: 2_650_000, confirmedBookings: 21 };
        return okReply(makeBooking(), { status: 201 });
      }),
    );
    const { user, router } = renderApp({ route: '/admin/stats', signedIn: admin });
    await expectTile('Tickets sold', '52');

    await act(() => router.navigate('/events/evt-1?book=1'));
    await user.click(await screen.findByRole('button', { name: 'Book 1 ticket' }));
    await screen.findByRole('dialog', { name: 'Booking confirmed' });
    await act(() => router.navigate('/admin/stats'));

    await expectTile('Tickets sold', '53');
    expect((await rowFor('Rock Night')).getByText('53 / 100')).toBeVisible();
  });

  it('shows the sale gone after cancelling a booking', async () => {
    const api = fakeAdminApi([rock]);
    fakeBookingApi([makeBooking()], {
      onCancel: () => {
        api.sales['evt-1'] = { ticketsSold: 50, revenue: 2_500_000, confirmedBookings: 19 };
      },
    });
    const { user, router } = renderApp({ route: '/admin/stats', signedIn: admin });
    await expectTile('Tickets sold', '52');

    await act(() => router.navigate('/bookings'));
    await user.click(await screen.findByRole('button', { name: 'Cancel booking for Rock Night' }));
    await user.click(await screen.findByRole('button', { name: 'Yes, cancel it' }));
    await screen.findByText('Booking cancelled');
    await act(() => router.navigate('/admin/stats'));

    await expectTile('Tickets sold', '50');
  });
});

describe('AdminStatsPage: who sees it', () => {
  const topBar = () => within(screen.getByRole('navigation', { name: 'Main' }));

  it('gives an admin a Stats link in the top bar', async () => {
    await openStats();
    // Let the page finish loading, so its request isn't counted against the next test.
    await table();

    expect(topBar().getByRole('link', { name: 'Stats' })).toHaveAttribute('href', '/admin/stats');
  });

  it('gives a user no Stats link, and says why the page is closed', async () => {
    renderApp({ route: '/admin/stats', signedIn: makeUser() });

    expect(await screen.findByRole('heading', { level: 1, name: 'Admins only' })).toBeVisible();
    expect(screen.getByText('Stats are only for admins.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Stats' })).not.toBeInTheDocument();
  });

  it('sends a guest to log in, and back afterwards', async () => {
    const { url } = renderApp({ route: '/admin/stats' });

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fadmin%2Fstats'));
  });
});

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';

import { queryClient } from '@/lib/queryClient';
import { failReply, pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { chooseFromMenu, hamlet, marathon, openAdmin, rock, rowFor, table } from '@/test/admin';
import { fakeAdminApi } from '@/test/fakeAdminApi';
import { renderApp } from '@/test/renderApp';
import { admin } from '@/test/admin';

const names = () =>
  table()
    .getAllByRole('row')
    .slice(1) // the header row
    .map((row) => within(row).getAllByRole('cell')[1]?.textContent);

describe('ManageEventsPage: the table', () => {
  it('has the columns Code, Name, Category, Starts, Price, Seats, Sold and one for the menu', async () => {
    await openAdmin();

    const headers = table()
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual([
      'Code',
      'Name',
      'Category',
      'Starts',
      'Price',
      'Seats',
      'Sold',
      'Actions',
    ]);
  });

  it('shows one row per event, in the order the API sends them', async () => {
    await openAdmin();

    expect(names()).toEqual(['Rock Night', 'City Marathon', 'Hamlet']);
  });

  it("shows an event's code in a monospace font, its category, start, price and seats", async () => {
    await openAdmin();

    const row = rowFor('Rock Night');
    expect(row.getByText('ROCK-2027')).toHaveClass('font-mono');
    expect(row.getByText('Concert')).toBeVisible();
    expect(row.getByText('6 Mar, 6:30 PM')).toBeVisible();
    expect(row.getByText('₹500')).toBeVisible();
    expect(row.getByText('48')).toBeVisible();
    expect(rowFor('City Marathon').getByText('8 Mar, 4 PM')).toBeVisible();
  });

  // X6.
  it('shows the tickets sold for each event, in the table and on the cards', async () => {
    await openAdmin();

    expect(rowFor('Rock Night').getByText('52')).toBeVisible();
    expect(rowFor('City Marathon').getByText('44')).toBeVisible();
    expect(rowFor('Hamlet').getByText('100')).toBeVisible();
    const [rockCard] = within(screen.getByRole('list', { name: 'Events as cards' })).getAllByRole(
      'listitem',
    );
    expect(within(rockCard!).getByText('Sold')).toBeVisible();
    expect(within(rockCard!).getByText('52')).toBeVisible();
  });

  it('writes a free event\'s price as "Free"', async () => {
    await openAdmin();

    expect(rowFor('City Marathon').getByText('Free')).toBeVisible();
  });

  it.each([
    [48, 'normal'],
    [11, 'normal'],
    [10, 'amber'],
    [6, 'amber'],
    [1, 'amber'],
    [0, 'red'],
  ])('shows %i seats in the %s colour', async (seats, colour) => {
    await openAdmin([makeEvent({ startsAt: rock.startsAt, seatsAvailable: seats })]);

    const cell = rowFor('Rock Night').getByText(String(seats));
    expect(cell.classList.contains('text-amber-700')).toBe(colour === 'amber');
    expect(cell.classList.contains('text-red-600')).toBe(colour === 'red');
  });

  it('has a New event button and a ⋯ menu on every row', async () => {
    await openAdmin();

    expect(screen.getByRole('button', { name: 'New event' })).toBeVisible();
    for (const name of ['Rock Night', 'City Marathon', 'Hamlet']) {
      expect(rowFor(name).getByRole('button', { name: `Actions for ${name}` })).toBeVisible();
    }
  });

  it('the ⋯ menu offers Edit, Add seats and Delete', async () => {
    const { user } = await openAdmin();

    await user.click(rowFor('Rock Night').getByRole('button', { name: 'Actions for Rock Night' }));

    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
    expect(items).toEqual(['Edit', 'Add seats', 'Delete']);
  });
});

describe('ManageEventsPage: on a phone', () => {
  // jsdom has no screen width: both layouts are in the page, and CSS shows one.
  const cards = () => within(screen.getByRole('list', { name: 'Events as cards' }));

  it('has the table from the md width up, and the cards below it', async () => {
    await openAdmin();

    expect(
      screen.getByRole('table', { name: 'Events' }).closest('.hidden.md\\:block'),
    ).not.toBeNull();
    expect(screen.getByRole('list', { name: 'Events as cards' })).toHaveClass('md:hidden');
  });

  it('shows one card per event with the same facts', async () => {
    await openAdmin();

    const items = cards().getAllByRole('listitem');
    expect(items).toHaveLength(3);
    const rockCard = within(items[0]!);
    expect(rockCard.getByText('Rock Night')).toBeVisible();
    expect(rockCard.getByText('ROCK-2027')).toHaveClass('font-mono');
    expect(rockCard.getByText('Concert')).toBeVisible();
    expect(rockCard.getByText('6 Mar, 6:30 PM')).toBeVisible();
    expect(rockCard.getByText('₹500')).toBeVisible();
    expect(rockCard.getByText('48')).toBeVisible();
  });

  it('colours the seats like the table: amber at 10 or fewer, red at 0', async () => {
    await openAdmin();

    const [, marathonCard, hamletCard] = cards().getAllByRole('listitem');
    expect(within(marathonCard!).getByText('6')).toHaveClass('text-amber-700');
    expect(within(hamletCard!).getByText('0')).toHaveClass('text-red-600');
  });

  it('has the same ⋯ menu: Delete from a card asks first, then deletes', async () => {
    const { api, user } = await openAdmin();

    await user.click(cards().getByRole('button', { name: 'Actions for City Marathon' }));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
      'Edit',
      'Add seats',
      'Delete',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Delete City Marathon?' })).getByRole(
        'button',
        { name: 'Yes, delete it' },
      ),
    );

    await waitFor(() => expect(api.deletes).toEqual(['evt-2']));
  });
});

describe('ManageEventsPage: filters and page live in the URL, like the events page', () => {
  it('asks GET /api/events for page 1 when no filter is set', async () => {
    const { api } = await openAdmin();

    expect(api.lists[0]).toEqual({ path: '/api/admin/events', params: { page: '1' } });
  });

  it('a shared link shows the same results: every filter and the page come from the URL', async () => {
    const { api } = await openAdmin(
      [rock, marathon, hamlet],
      { meta: { page: 2, total: 36, totalPages: 3 } },
      '/admin/events?name=rock&venue=palace&category=concert&from=2099-03-01&to=2099-03-08&minPrice=500&maxPrice=1000&page=2',
    );

    expect(api.lists[0]).toEqual({
      path: '/api/admin/events',
      params: {
        name: 'rock',
        venue: 'palace',
        category: 'concert',
        from: '2099-02-28T18:30:00.000Z',
        to: '2099-03-08T18:29:59.999Z',
        minPrice: '50000',
        maxPrice: '100000',
        page: '2',
      },
    });
    expect(screen.getByLabelText('Search by name')).toHaveValue('rock');
    expect(screen.getByLabelText('Venue')).toHaveValue('palace');
    expect(screen.getByRole('button', { name: 'Concert' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('From')).toHaveValue('2099-03-01');
    expect(screen.getByLabelText('To')).toHaveValue('2099-03-08');
    expect(screen.getByLabelText('Min price')).toHaveValue(500);
    expect(screen.getByLabelText('Max price')).toHaveValue(1000);
    expect(screen.getByText('Page 2 of 3')).toBeVisible();
  });

  it('ignores values in the URL that make no sense', async () => {
    const { api } = await openAdmin(
      [rock],
      {},
      '/admin/events?page=abc&category=opera&minPrice=-5&from=not-a-day',
    );

    expect(api.lists[0]).toEqual({ path: '/api/admin/events', params: { page: '1' } });
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignores a shared link price that is below zero or over what the API takes', async () => {
    const { api } = await openAdmin([rock], {}, '/admin/events?minPrice=-5&maxPrice=99999999');

    expect(api.lists[0]).toEqual({ path: '/api/admin/events', params: { page: '1' } });
    expect(screen.getByLabelText('Min price')).toHaveValue(null);
    expect(screen.getByLabelText('Max price')).toHaveValue(null);
  });

  it.each([
    ['/admin/events?maxPrice=500', 'Max price', 500, 'false'],
    ['/admin/events?free=1', 'Max price', null, 'true'],
  ])('%s: typing an unusable price changes nothing', async (route, label, shown, free) => {
    const { api, url } = await openAdmin([rock], {}, route);
    const before = api.lists.length;

    fireEvent.change(screen.getByLabelText(label), { target: { value: '-5' } });
    await delay(400); // longer than the box waits

    expect(url()).toBe(route);
    expect(api.lists).toHaveLength(before);
    expect(screen.getByLabelText(label)).toHaveValue(shown);
    expect(screen.getByRole('button', { name: 'Free' })).toHaveAttribute('aria-pressed', free);
  });

  it('sends the sort to the admin list', async () => {
    const { api } = await openAdmin([rock], {}, '/admin/events?sort=name');

    expect(api.lists[0]).toEqual({
      path: '/api/admin/events',
      params: { sort: 'name', page: '1' },
    });
  });

  it('waits 300 ms after typing stops, then searches once with the whole text', async () => {
    const { api, user, url } = await openAdmin();
    const before = api.lists.length;

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    expect(api.lists).toHaveLength(before); // nothing yet

    await waitFor(() => expect(url()).toBe('/admin/events?name=rock'));
    const searches = () => api.lists.slice(before);
    await waitFor(() => expect(searches()).toHaveLength(1));
    expect(searches()).toEqual([
      { path: '/api/admin/events', params: { name: 'rock', page: '1' } },
    ]);
  });

  it('a category chip filters at once, adds a history entry, and goes back to page 1', async () => {
    const { api, user, url, router } = await openAdmin([rock], {}, '/admin/events?page=3');

    await user.click(screen.getByRole('button', { name: 'Concert' }));

    expect(url()).toBe('/admin/events?category=concert');
    expect(router.state.historyAction).toBe('PUSH');
    await waitFor(() =>
      expect(api.lists).toContainEqual({
        path: '/api/admin/events',
        params: { category: 'concert', page: '1' },
      }),
    );
  });

  it('has the same quick filters', async () => {
    const { user, url, api } = await openAdmin();
    const chips = within(screen.getByRole('group', { name: 'Quick filters' }));

    await user.click(chips.getByRole('button', { name: 'Free' }));

    expect(url()).toBe('/admin/events?free=1');
    await waitFor(() =>
      expect(api.lists).toContainEqual({
        path: '/api/admin/events',
        params: { maxPrice: '0', page: '1' },
      }),
    );
  });

  it('Next and Previous change the page in the URL and keep the filters', async () => {
    const { api, user, url } = await openAdmin(
      [rock],
      { meta: { page: 1, total: 36, totalPages: 3 } },
      '/admin/events?category=concert',
    );

    await user.click(screen.getByRole('link', { name: 'Next' }));

    await waitFor(() => expect(url()).toBe('/admin/events?category=concert&page=2'));
    await waitFor(() =>
      expect(api.lists).toContainEqual({
        path: '/api/admin/events',
        params: { category: 'concert', page: '2' },
      }),
    );
  });

  it.each([
    ['Search by name', 'name'],
    ['Venue', 'venue'],
  ])('%s: a longer paste is cut to the 100 characters the search takes', async (label, key) => {
    const kept = 'a'.repeat(100);
    const { api, user, url } = await openAdmin();

    await user.click(screen.getByLabelText(label));
    await user.paste(`${kept}b`);
    await delay(400); // longer than the box waits

    expect(screen.getByLabelText(label)).toHaveValue(kept);
    expect(url()).toBe(`/admin/events?${key}=${kept}`);
    await waitFor(() => expect(api.lists.at(-1)!.params).toMatchObject({ [key]: kept }));
  });

  it('"Clear filters" empties the URL', async () => {
    const { user, url } = await openAdmin([rock], {}, '/admin/events?category=concert&page=2');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(url()).toBe('/admin/events'));
  });
});

describe('ManageEventsPage: the four states', () => {
  it('shows placeholders while loading, then the table', async () => {
    fakeAdminApi([rock], {
      list: async () => {
        await delay(100);
        return pageReply([rock]);
      },
    });
    renderApp({ route: '/admin/events', signedIn: admin });

    expect(await screen.findByRole('status', { name: 'Loading events' })).toBeVisible();
    expect(await screen.findByRole('table', { name: 'Events' })).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading events' })).not.toBeInTheDocument();
  });

  it('says so when there are no events at all', async () => {
    fakeAdminApi([]);
    renderApp({ route: '/admin/events', signedIn: admin });

    expect(await screen.findByRole('heading', { name: 'No events yet' })).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New event' })).toBeVisible(); // still in the header
  });

  it('says so when no event matches the filters, and Clear filters shows them again', async () => {
    const api = fakeAdminApi([rock], {
      list: ({ params }) => (params.category ? pageReply([]) : pageReply([rock])),
    });
    const { user, url } = renderApp({
      route: '/admin/events?category=sports',
      signedIn: admin,
    });

    expect(
      await screen.findByRole('heading', { name: 'No events match your filters' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByRole('table', { name: 'Events' })).toBeVisible();
    expect(url()).toBe('/admin/events');
    expect(api.lists.length).toBeGreaterThan(1);
  });

  it('does not speak of words when only a chip is filtering', async () => {
    fakeAdminApi([rock], { list: () => pageReply([]) });
    renderApp({ route: '/admin/events?when=today', signedIn: admin });

    expect(
      await screen.findByRole('heading', { name: 'No events match your filters' }),
    ).toBeVisible();
    expect(screen.getByText('Change the filters above, or clear them.')).toBeVisible();
  });

  it('shows an error with Try again, and the table once it works', async () => {
    let calls = 0;
    fakeAdminApi([rock], {
      list: () => {
        calls += 1;
        return calls === 1 ? failReply(500, { message: 'boom' }) : pageReply([rock]);
      },
    });
    const { user } = renderApp({ route: '/admin/events', signedIn: admin });

    const alert = within(await screen.findByRole('alert'));
    expect(alert.getByText("Couldn't load events")).toBeVisible();
    expect(alert.getByText('Something went wrong. Please try again.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'New event' })).toBeVisible();

    await user.click(alert.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('table', { name: 'Events' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ManageEventsPage: Delete', () => {
  const askToDelete = async (name = 'Rock Night', options?: Parameters<typeof fakeAdminApi>[1]) => {
    const opened = await openAdmin([rock, marathon, hamlet], options);
    await chooseFromMenu(opened.user, name, 'Delete');
    const popup = within(await screen.findByRole('dialog', { name: `Delete ${name}?` }));
    return { ...opened, popup };
  };

  it('asks first, with a warning that says what happens, and sends nothing yet', async () => {
    const { api, popup } = await askToDelete();

    expect(
      popup.getByText('Its confirmed bookings will be cancelled. This cannot be undone.'),
    ).toBeVisible();
    expect(popup.getByRole('button', { name: 'Yes, delete it' })).toBeVisible();
    expect(api.deletes).toEqual([]);
  });

  it('warns that everyone with a booking will be emailed (backend/background-jobs §9)', async () => {
    const { popup } = await askToDelete();

    expect(popup.getByText('Everyone with a booking will be emailed.')).toBeVisible();
  });

  it('does nothing when the popup is closed', async () => {
    const { api, user } = await askToDelete();

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Delete Rock Night?' })).not.toBeInTheDocument(),
    );
    expect(api.deletes).toEqual([]);
    expect(names()).toContain('Rock Night');
    expect(screen.queryByText('Event deleted')).not.toBeInTheDocument();
  });

  it('deletes that event once, says so in a toast, and the row goes away', async () => {
    const { api, user, popup } = await askToDelete('City Marathon');

    await user.click(popup.getByRole('button', { name: 'Yes, delete it' }));

    expect(await screen.findByText('Event deleted')).toBeVisible();
    expect(api.deletes).toEqual(['evt-2']);
    await waitFor(() => expect(names()).toEqual(['Rock Night', 'Hamlet']));
  });

  it("reloads the lists, its bookings and the admin tables, and forgets that event's page", async () => {
    queryClient.setQueryData(['events', 'list', { page: 1 }], { items: [], meta: {} });
    queryClient.setQueryData(['events', 'detail', 'evt-1'], rock);
    queryClient.setQueryData(['events', 'detail', 'evt-2'], marathon);
    queryClient.setQueryData(['bookings', 'list', 'all'], []);
    queryClient.setQueryData(['admin', 'events', { page: 9 }], { items: [], meta: {} });
    const { user, popup } = await askToDelete();

    await user.click(popup.getByRole('button', { name: 'Yes, delete it' }));
    await screen.findByText('Event deleted');

    await waitFor(() =>
      expect(queryClient.getQueryState(['events', 'list', { page: 1 }])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['bookings', 'list', 'all'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['admin', 'events', { page: 9 }])?.isInvalidated).toBe(true);
    // Its page is gone from the cache, so anyone opening it gets a fresh 404 ...
    expect(queryClient.getQueryData(['events', 'detail', 'evt-1'])).toBeUndefined();
    // ... and another event's page stays.
    expect(queryClient.getQueryData(['events', 'detail', 'evt-2'])).toBeDefined();
  });

  it.each([
    [409, 'This event has already started'],
    [404, 'Event not found'],
  ])(
    '%i: shows "Could not delete" with the server\'s message, and reloads the table',
    async (status, message) => {
      const { api, user, popup } = await askToDelete('Rock Night', {
        remove: () => failReply(status, { message }),
      });
      const before = api.lists.length;
      queryClient.setQueryData(['events', 'detail', 'evt-9'], rock);

      await user.click(popup.getByRole('button', { name: 'Yes, delete it' }));

      const error = within(await screen.findByRole('dialog', { name: 'Could not delete' }));
      expect(error.getByText(message)).toBeVisible();
      await waitFor(() => expect(api.lists.length).toBeGreaterThan(before));
      expect(queryClient.getQueryState(['events', 'detail', 'evt-9'])?.isInvalidated).toBe(true);
      expect(screen.queryByText('Event deleted')).not.toBeInTheDocument();
    },
  );
});

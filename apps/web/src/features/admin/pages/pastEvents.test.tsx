import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { admin, marathon, openAdmin, rock, rowFor } from '@/test/admin';
import { pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { fakeAdminApi } from '@/test/fakeAdminApi';
import { renderApp } from '@/test/renderApp';

// X9: the Upcoming / Past switch of the admin pages.
const gone = makeEvent({
  id: 'evt-old',
  code: 'OLD-2020',
  name: 'Old Gala',
  startsAt: '2020-01-10T13:00:00.000Z',
});

const tab = (name: 'Upcoming' | 'Past') => screen.getByRole('tab', { name });
const STARTED = 'This event has started';

describe('ManageEventsPage: past events', () => {
  it('starts on Upcoming, and asks as before', async () => {
    const { api } = await openAdmin();

    expect(tab('Upcoming')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Past')).toHaveAttribute('aria-selected', 'false');
    expect(api.lists[0]).toEqual({ path: '/api/admin/events', params: { page: '1' } });
  });

  it('Past goes in the URL and asks for the past events', async () => {
    const { api, user, url } = await openAdmin();

    await user.click(tab('Past'));

    await waitFor(() => expect(url()).toBe('/admin/events?tab=past'));
    await waitFor(() =>
      expect(api.lists).toContainEqual({
        path: '/api/admin/events',
        params: { when: 'past', page: '1' },
      }),
    );
  });

  it('keeps the filters and goes back to page 1; Clear filters keeps the tab', async () => {
    const { user, url } = await openAdmin(
      [rock],
      { meta: { page: 2, total: 36, totalPages: 3 } },
      '/admin/events?category=concert&page=2',
    );

    await user.click(tab('Past'));
    await waitFor(() => expect(url()).toBe('/admin/events?category=concert&tab=past'));
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(url()).toBe('/admin/events?tab=past'));
    expect(tab('Past')).toHaveAttribute('aria-selected', 'true');
  });

  it('calls the date order "Latest" there', async () => {
    await openAdmin([gone], {}, '/admin/events?tab=past');

    const sort = screen.getByLabelText('Sort by');
    expect(within(sort).getByRole('option', { name: 'Latest' })).toHaveValue('date');
    expect(within(sort).queryByRole('option', { name: 'Soonest' })).not.toBeInTheDocument();
  });

  it('turns the menu of a started event off, and says why', async () => {
    const { user, api } = await openAdmin([gone], {}, '/admin/events?tab=past');

    await user.click(rowFor('Old Gala').getByRole('button', { name: 'Actions for Old Gala' }));

    const menu = within(await screen.findByRole('menu'));
    expect(menu.getByText(STARTED)).toBeVisible();
    for (const item of menu.getAllByRole('menuitem')) {
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(item).toHaveAccessibleDescription(STARTED);
    }
    expect(menu.getAllByRole('menuitem')).toHaveLength(3);
    expect(api.deletes).toEqual([]);
  });

  it('leaves the menu of an upcoming event on', async () => {
    const { user } = await openAdmin([rock, marathon]);

    await user.click(rowFor('Rock Night').getByRole('button', { name: 'Actions for Rock Night' }));

    const menu = within(await screen.findByRole('menu'));
    expect(menu.queryByText(STARTED)).not.toBeInTheDocument();
    for (const item of menu.getAllByRole('menuitem')) {
      expect(item).not.toHaveAttribute('aria-disabled');
    }
  });

  it('says so when there are no past events', async () => {
    fakeAdminApi([], { list: () => pageReply([]) });
    renderApp({ route: '/admin/events?tab=past', signedIn: admin });

    expect(await screen.findByRole('heading', { name: 'No past events' })).toBeVisible();
  });
});

describe('AdminStatsPage: past events', () => {
  const open = async (route: string) => {
    const api = fakeAdminApi([gone]);
    const result = renderApp({ route, signedIn: admin });
    await screen.findByRole('table');
    return { ...result, api };
  };

  it('asks for both as before on Upcoming', async () => {
    const { api } = await open('/admin/stats');

    expect(api.statsAsked).toEqual([{}]);
    expect(screen.getByText('Upcoming events')).toBeVisible();
  });

  it('Past asks for the past totals and table, and names the tile', async () => {
    const { api, user, url } = await open('/admin/stats');

    await user.click(tab('Past'));

    await waitFor(() => expect(url()).toBe('/admin/stats?tab=past'));
    expect(await screen.findByText('Past events')).toBeVisible();
    await waitFor(() => expect(api.statsAsked).toContainEqual({ when: 'past' }));
    expect(api.lists).toContainEqual({
      path: '/api/admin/events',
      params: { when: 'past', page: '1' },
    });
    expect(screen.queryByText('Upcoming events')).not.toBeInTheDocument();
  });
});

import { screen, waitFor, within } from '@testing-library/react';
import { HttpResponse, http as rest } from 'msw';
import { describe, expect, it } from 'vitest';

import { useAuthStore } from '@/features/auth';
import { queryClient } from '@/lib/queryClient';
import { okReply } from '@/test/envelope';
import { makeBooking } from '@/test/factories/booking';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

const user = makeUser({ name: 'Asha Rao', email: 'asha@example.com' });
const admin = makeUser({ id: 'admin-1', name: 'Dev Admin', role: 'ADMIN' });

const topBar = () => within(screen.getByRole('banner'));
const mainNav = () => within(screen.getByRole('navigation', { name: 'Main' }));

describe('top bar', () => {
  it('shows a guest the app name, Events, Log in and Sign up', async () => {
    renderApp({ route: '/events' });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(topBar().getByRole('link', { name: 'Event Booking' })).toHaveAttribute(
      'href',
      '/events',
    );
    expect(mainNav().getByRole('link', { name: 'Events' })).toBeVisible();
    expect(mainNav().queryByRole('link', { name: 'My bookings' })).not.toBeInTheDocument();
    expect(topBar().getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/register');
  });

  it('sends Log in back to the current page afterwards', async () => {
    renderApp({ route: '/events?category=concert' });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(topBar().getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fevents%3Fcategory%3Dconcert',
    );
  });

  it('shows neither Log in nor the account menu while the session loads', async () => {
    renderApp({ route: '/events', sessionLoading: true });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(topBar().queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
    expect(topBar().queryByRole('button', { name: /account menu/i })).not.toBeInTheDocument();
  });

  it('shows a user My bookings and their account menu, but not Manage events', async () => {
    renderApp({ route: '/events', signedIn: user });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(mainNav().getByRole('link', { name: 'My bookings' })).toHaveAttribute(
      'href',
      '/bookings',
    );
    expect(mainNav().queryByRole('link', { name: 'Manage events' })).not.toBeInTheDocument();
    expect(
      topBar().getByRole('button', { name: 'Account menu for Asha Rao, AR' }),
    ).toHaveTextContent('AR');
    expect(topBar().queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
  });

  it('shows an admin Manage events as well', async () => {
    renderApp({ route: '/events', signedIn: admin });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(mainNav().getByRole('link', { name: 'Manage events' })).toHaveAttribute(
      'href',
      '/admin/events',
    );
    expect(mainNav().getByRole('link', { name: 'My bookings' })).toBeVisible();
  });

  it('marks the current page in the menu', async () => {
    renderApp({ route: '/bookings', signedIn: user });

    await screen.findByRole('heading', { name: 'My bookings' });
    expect(mainNav().getByRole('link', { name: 'My bookings' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(mainNav().getByRole('link', { name: 'Events' })).not.toHaveAttribute('aria-current');
  });

  it('starts with a skip link to the page content', async () => {
    renderApp({ route: '/events' });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('leaves focus alone when the app first opens', async () => {
    renderApp({ route: '/events' });

    const title = await screen.findByRole('heading', { level: 1, name: 'Upcoming events' });
    expect(title).not.toHaveFocus();
  });

  it('moves focus to the new page heading after following a link', async () => {
    const { user: person } = renderApp({ route: '/events', signedIn: user });
    await screen.findByRole('heading', { name: 'Upcoming events' });

    await person.click(mainNav().getByRole('link', { name: 'My bookings' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'My bookings' })).toHaveFocus(),
    );
  });

  it('puts the links in a menu on phones', async () => {
    const { user: person } = renderApp({ route: '/events', signedIn: user });
    await screen.findByRole('heading', { name: 'Upcoming events' });

    await person.click(topBar().getByRole('button', { name: 'Open menu' }));

    const sheet = within(await screen.findByRole('dialog', { name: 'Menu' }));
    expect(sheet.getByRole('link', { name: 'Events' })).toBeVisible();
    expect(sheet.getByRole('link', { name: 'My bookings' })).toBeVisible();
  });
});

describe('account menu', () => {
  const openMenu = async () => {
    const result = renderApp({ route: '/bookings', signedIn: user });
    await screen.findByRole('heading', { name: 'My bookings' });
    await result.user.click(screen.getByRole('button', { name: 'Account menu for Asha Rao, AR' }));
    return result;
  };

  it('shows the name and email', async () => {
    await openMenu();

    const menu = within(await screen.findByRole('menu'));
    expect(menu.getByText('Asha Rao')).toBeVisible();
    expect(menu.getByText('asha@example.com')).toBeVisible();
  });

  it('logs out: ends the session on the server, clears the user and the cache, goes to events', async () => {
    let loggedOut = false;
    server.use(
      rest.post('/api/auth/logout', () => {
        loggedOut = true;
        return okReply(null);
      }),
    );
    queryClient.setQueryData(['bookings', 'list', 'all'], {
      pages: [{ items: [makeBooking()], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } }],
      pageParams: [1],
    });
    const { user: person, url } = await openMenu();

    await person.click(await screen.findByRole('menuitem', { name: 'Log out' }));

    await waitFor(() => expect(url()).toBe('/events'));
    expect(loggedOut).toBe(true);
    expect(useAuthStore.getState().user).toBeNull();
    expect(queryClient.getQueryData(['bookings', 'list', 'all'])).toBeUndefined();
    expect(await topBar().findByRole('link', { name: 'Log in' })).toBeVisible();
  });

  it('still logs out in this tab when the server cannot be reached', async () => {
    server.use(rest.post('/api/auth/logout', () => HttpResponse.error()));
    const { user: person, url } = await openMenu();

    await person.click(await screen.findByRole('menuitem', { name: 'Log out' }));

    await waitFor(() => expect(url()).toBe('/events'));
    expect(useAuthStore.getState().user).toBeNull();
  });
});

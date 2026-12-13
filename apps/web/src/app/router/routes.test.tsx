import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeUser } from '@/test/factories/user';
import routesSource from './routes.tsx?raw';
import { routes } from './routes';
import type { RouteObject } from 'react-router';
import { renderApp } from '@/test/renderApp';

const user = makeUser();
const admin = makeUser({ id: 'admin-1', name: 'Dev Admin', role: 'ADMIN' });

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('routes', () => {
  it('sends / to the events page', async () => {
    const { url } = renderApp({ route: '/' });

    await heading('Upcoming events');
    expect(url()).toBe('/events');
  });

  it('shows the events page to a guest', async () => {
    renderApp({ route: '/events' });

    expect(await heading('Upcoming events')).toBeVisible();
  });

  it('shows the events page at once, without waiting for the session (public)', async () => {
    renderApp({ route: '/events', sessionLoading: true });

    expect(await heading('Upcoming events')).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading your account' })).not.toBeInTheDocument();
  });

  it('shows a not-found page for an unknown path', async () => {
    renderApp({ route: '/no-such-page' });

    expect(await heading("This page doesn't exist")).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to events' })).toHaveAttribute('href', '/events');
  });
});

describe('RequireAuth', () => {
  it('shows the splash on a login-only page while the session loads', async () => {
    renderApp({ route: '/bookings', sessionLoading: true });

    expect(await screen.findByRole('status', { name: 'Loading your account' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'My bookings' })).not.toBeInTheDocument();
  });

  it('sends a guest to login and remembers the page, query included', async () => {
    const { url } = renderApp({ route: '/bookings?tab=past' });

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fbookings%3Ftab%3Dpast'));
  });

  it('lets a logged-in user in', async () => {
    renderApp({ route: '/bookings', signedIn: user });

    expect(await heading('My bookings')).toBeVisible();
  });
});

describe('RequireAdmin', () => {
  it('sends a guest to login first', async () => {
    const { url } = renderApp({ route: '/admin/events' });

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fadmin%2Fevents'));
  });

  it('tells a normal user the page is for admins, instead of a silent redirect', async () => {
    const { url } = renderApp({ route: '/admin/events', signedIn: user });

    expect(await heading('Admins only')).toBeVisible();
    expect(screen.getByText('Manage events is only for admins.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to events' })).toHaveAttribute('href', '/events');
    expect(screen.queryByRole('heading', { name: 'Manage events' })).not.toBeInTheDocument();
    expect(url()).toBe('/admin/events'); // the address stays, so it says which page
  });

  it('lets an admin in (the page is loaded lazily)', async () => {
    renderApp({ route: '/admin/events', signedIn: admin });

    expect(await heading('Manage events')).toBeVisible();
  });
});

describe('the admin route is loaded lazily', () => {
  const find = (list: RouteObject[], path: string): RouteObject | undefined => {
    for (const route of list) {
      if (route.path === path) return route;
      const inside = route.children && find(route.children, path);
      if (inside) return inside;
    }
  };

  it('loads its page on demand: the route has `lazy`, not an element', () => {
    const route = find(routes, 'admin/events');

    expect(route).toBeDefined();
    expect(typeof route?.lazy).toBe('function');
    expect(route?.Component).toBeUndefined();
    expect(route?.element).toBeUndefined();
  });

  it('never imports the admin feature at the top of the router, so it stays out of the first download', () => {
    expect(routesSource).not.toMatch(/^import .*features\/admin/m);
    expect(routesSource).toMatch(/import\('@\/features\/admin\//);
  });
});

describe('GuestOnly', () => {
  it('shows the login page to a guest', async () => {
    renderApp({ route: '/login' });

    expect(await heading('Log in')).toBeVisible();
  });

  it('shows the splash while the session loads, so the form never flashes', async () => {
    renderApp({ route: '/login', sessionLoading: true });

    expect(await screen.findByRole('status', { name: 'Loading your account' })).toBeVisible();
  });

  it('sends a logged-in user to the events page', async () => {
    const { url } = renderApp({ route: '/login', signedIn: user });

    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('sends a logged-in user to the page in `redirect`', async () => {
    const { url } = renderApp({
      route: '/login?redirect=%2Fbookings%3Ftab%3Dpast',
      signedIn: user,
    });

    await waitFor(() => expect(url()).toBe('/bookings?tab=past'));
  });

  it('never follows a redirect to another website', async () => {
    const { url } = renderApp({ route: '/login?redirect=%2F%2Fevil.com', signedIn: user });

    await waitFor(() => expect(url()).toBe('/events'));
  });
});

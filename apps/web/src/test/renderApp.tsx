import type { PublicUser } from '@event-booking/shared';
import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { AppProviders } from '@/app/providers/AppProviders';
import { routes } from '@/app/router/routes';
import { useAuthStore } from '@/features/auth';

type Options = {
  route?: string; // the URL the app opens at
  signedIn?: PublicUser; // leave out for a guest
  sessionLoading?: boolean; // the first /me check hasn't answered yet
  routeTree?: RouteObject[]; // a different route tree, for testing one piece
};

// Renders the real app (providers, layouts, guards, pages) at one URL.
export function renderApp({
  route = '/',
  signedIn,
  sessionLoading = false,
  routeTree = routes,
}: Options = {}) {
  useAuthStore.setState(
    sessionLoading
      ? { user: null, status: 'loading' }
      : { user: signedIn ?? null, status: 'ready' },
  );
  const router = createMemoryRouter(routeTree, { initialEntries: [route] });
  const user = userEvent.setup();

  // StrictMode, like main.tsx: effects run twice in development, and the
  // pages must cope (e.g. a one-time link is still used only once).
  render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  );

  const url = () => router.state.location.pathname + router.state.location.search;
  return { router, user, url };
}

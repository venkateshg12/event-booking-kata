import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderApp } from '@/test/renderApp';

// The app's name is Seatwise, with its logo beside it. The logo is the favicon
// file, so both always look the same; it is decoration, so it has no name.
const expectLogoBeside = (name: HTMLElement) => {
  const logo = name.querySelector('img');
  expect(logo).toHaveAttribute('src', '/favicon.svg');
  expect(logo).toHaveAttribute('alt', '');
};

describe('the name and logo', () => {
  it('are in the top bar', async () => {
    renderApp({ route: '/events' });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expectLogoBeside(within(screen.getByRole('banner')).getByRole('link', { name: 'Seatwise' }));
  });

  it('are above the auth pages', async () => {
    renderApp({ route: '/login' });

    expectLogoBeside(await screen.findByRole('link', { name: 'Seatwise' }));
  });

  it('are on the splash while the session is checked', async () => {
    renderApp({ route: '/bookings', sessionLoading: true });

    const splash = await screen.findByRole('status', { name: 'Loading your account' });
    expect(splash).toHaveTextContent('Seatwise');
    expectLogoBeside(splash);
  });
});

import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';

// Google's consent screen needs a public home page, privacy policy and terms
// of service, so these two pages open for everyone, logged in or not.
const footer = () => within(screen.getByRole('contentinfo'));

describe('privacy policy', () => {
  it('opens for a guest and says what is stored, why and how to have it deleted', async () => {
    renderApp({ route: '/privacy' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
    for (const section of ['What we store', 'Why', 'Cookies', 'Google sign-in', 'Your choices']) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeVisible();
    }
    expect(screen.getByText(/never sold/i)).toBeVisible();
    expect(screen.getByRole('link', { name: 'kataproject12@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:kataproject12@gmail.com',
    );
    expect(document.title).toBe('Privacy policy · Seatwise');
  });

  it('opens for a logged-in user too', async () => {
    renderApp({ route: '/privacy', signedIn: makeUser() });

    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
  });
});

describe('terms of service', () => {
  it('opens for a guest and says it is a demo with no real tickets', async () => {
    renderApp({ route: '/terms' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Terms of service' }),
    ).toBeVisible();
    expect(screen.getByText(/no real tickets/i)).toBeVisible();
    expect(screen.getByRole('link', { name: 'privacy policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(document.title).toBe('Terms of service · Seatwise');
  });
});

describe('footer', () => {
  it('links to both pages from the events page', async () => {
    const { user, url } = renderApp({ route: '/events' });

    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(footer().getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');

    await user.click(footer().getByRole('link', { name: 'Privacy' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
    expect(url()).toBe('/privacy');
  });

  it('is on the login page too, where Google sign-in starts', async () => {
    renderApp({ route: '/login' });

    await screen.findByRole('heading', { name: 'Log in' });
    expect(footer().getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    expect(footer().getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
  });
});

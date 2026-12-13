import { screen, waitFor, within } from '@testing-library/react';
import { delay, http as rest } from 'msw';
import { describe, expect, it } from 'vitest';

import { loadSession, useAuthStore } from '@/features/auth';
import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';
import { server } from '@/test/server';

const asha = makeUser();

describe('VerifyEmailPage', () => {
  it('says it is activating while it waits', async () => {
    recordPosts('/api/auth/verify/link-token', async () => {
      await delay(100);
      return okReply(asha);
    });
    const { url } = renderApp({ route: '/auth/verify/link-token' });

    expect(await screen.findByText('Activating your account…')).toBeVisible();
    // Let the reply land, so it can't log the next test in.
    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('uses the one-time link once, logs the user in and goes to events', async () => {
    const sent = recordPosts('/api/auth/verify/link-token', () => okReply(asha));
    const { url } = renderApp({ route: '/auth/verify/link-token' });

    await waitFor(() => expect(url()).toBe('/events'));
    expect(useAuthStore.getState().user).toEqual(asha);
    expect(await screen.findByText('Account activated')).toBeVisible();
    expect(sent).toHaveLength(1); // even though StrictMode runs effects twice
  });

  it('keeps them logged in when the start-up session check answers afterwards', async () => {
    // main.tsx starts this check as the page opens. Its "no session" can arrive
    // after the link has already logged them in.
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      rest.get('/api/auth/session', () => failReply(401, { message: 'Token expired' })),
      rest.post('/api/auth/refresh', async () => {
        await held;
        return failReply(401, { message: 'Session ended' });
      }),
    );
    recordPosts('/api/auth/verify/link-token', () => okReply(asha));
    const { url } = renderApp({ route: '/auth/verify/link-token', sessionLoading: true });
    const checking = loadSession();

    await waitFor(() => expect(url()).toBe('/events'));
    answer();
    await checking;

    expect(useAuthStore.getState().user).toEqual(asha);
    expect(await screen.findByRole('button', { name: /Account menu for Asha Rao/ })).toBeVisible();
  });

  it('explains an expired or used link, with a way back to login', async () => {
    recordPosts('/api/auth/verify/old-token', () =>
      failReply(400, { message: 'This link is invalid or has expired' }),
    );
    const { user, url } = renderApp({ route: '/auth/verify/old-token' });

    const popup = within(await screen.findByRole('dialog', { name: 'Link expired' }));
    expect(popup.getByText(/This link is invalid or has expired/)).toBeVisible();

    await user.click(popup.getByRole('button', { name: 'Back to login' }));
    await waitFor(() => expect(url()).toBe('/login'));
  });
});

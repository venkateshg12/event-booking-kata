import { act, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse, delay, http as rest } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadSession, useAuthStore } from '@/features/auth';
import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';
import { server } from '@/test/server';

const asha = makeUser();

afterEach(() => {
  vi.useRealTimers();
});

// A reply that waits until the test lets it go.
const held = () => {
  let release!: () => void;
  const until = new Promise<void>((resolve) => (release = resolve));
  return { until, release };
};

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

  // main.tsx starts the session check as the page opens. If the link were used
  // at the same moment, the check's refresh could put an older account's
  // cookies over the new ones, so the link waits for it.
  it('activates only after the start-up session check, and keeps them logged in', async () => {
    const answer = held();
    server.use(
      rest.get('/api/auth/session', () => failReply(401, { message: 'Token expired' })),
      rest.post('/api/auth/refresh', async () => {
        await answer.until;
        return failReply(401, { message: 'Session ended' });
      }),
    );
    const sent = recordPosts('/api/auth/verify/link-token', () => okReply(asha));
    const checking = loadSession();
    const { url } = renderApp({ route: '/auth/verify/link-token', sessionLoading: true });

    expect(await screen.findByText('Activating your account…')).toBeVisible();
    await act(() => delay(100));
    expect(sent).toHaveLength(0);
    answer.release();
    await checking;

    await waitFor(() => expect(url()).toBe('/events'));
    expect(sent).toHaveLength(1);
    expect(useAuthStore.getState().user).toEqual(asha);
    expect(await screen.findByRole('button', { name: /Account menu for Asha Rao/ })).toBeVisible();
  });

  it('activates when the start-up session check fails', async () => {
    server.use(rest.get('/api/auth/session', () => HttpResponse.error()));
    recordPosts('/api/auth/verify/link-token', () => okReply(asha));
    void loadSession();
    const { url } = renderApp({ route: '/auth/verify/link-token', sessionLoading: true });

    await waitFor(() => expect(url()).toBe('/events'));
    expect(useAuthStore.getState().user).toEqual(asha);
  });

  it('waits 5 seconds at most for the check, and its late answer changes nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const answer = held();
    server.use(
      rest.get('/api/auth/session', async () => {
        await answer.until;
        return okReply({ user: null });
      }),
    );
    const sent = recordPosts('/api/auth/verify/link-token', () => okReply(asha));
    const checking = loadSession();
    const { url } = renderApp({ route: '/auth/verify/link-token', sessionLoading: true });
    expect(await screen.findByText('Activating your account…')).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(sent).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(1000));

    await waitFor(() => expect(url()).toBe('/events'));
    expect(sent).toHaveLength(1);
    answer.release();
    await checking;
    expect(useAuthStore.getState().user).toEqual(asha);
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

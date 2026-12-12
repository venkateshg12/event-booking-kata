import { QueryClient } from '@tanstack/react-query';
import { HttpResponse, delay, http as rest } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { http } from '@/lib/http';
import { queryClient } from '@/lib/queryClient';
import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { server } from '@/test/server';

import { useAuthStore } from '../store/auth.store';
import { clearSession, loadSession } from './session';

const user = makeUser();

const meReturns = (...replies: Array<() => Response>) => {
  let call = 0;
  server.use(rest.get('/api/auth/me', () => replies[Math.min(call++, replies.length - 1)]!()));
};

const refreshReturns = (status: 200 | 401) =>
  server.use(
    rest.post('/api/auth/refresh', () =>
      status === 200 ? okReply(null) : failReply(401, { message: 'Session ended' }),
    ),
  );

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState());
  queryClient.clear();
});

describe('auth store', () => {
  it('starts with no user while the session is still loading', () => {
    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'loading' });
  });

  it('setUser stores the user and marks the session known', () => {
    useAuthStore.getState().setUser(user);

    expect(useAuthStore.getState()).toMatchObject({ user, status: 'ready' });
  });

  it('clearUser removes the user and marks the session known', () => {
    useAuthStore.getState().setUser(user);
    useAuthStore.getState().clearUser();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
  });
});

describe('loadSession', () => {
  it('stores the user when /me answers', async () => {
    meReturns(() => okReply(user));

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user, status: 'ready' });
  });

  it('refreshes an old access token and then stores the user', async () => {
    meReturns(
      () => failReply(401, { message: 'Token expired' }),
      () => okReply(user),
    );
    refreshReturns(200);

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user, status: 'ready' });
  });

  it('makes the visitor a guest when there is no session', async () => {
    meReturns(() => failReply(401, { message: 'Not logged in' }));
    refreshReturns(401);

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
  });

  it('makes the visitor a guest when the server cannot be reached', async () => {
    meReturns(() => HttpResponse.error());

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
  });

  it('keeps the public list a guest is loading while the session check fails', async () => {
    // Found by the Playwright run: the first guest visit hung on "Loading events"
    // because the failed refresh wiped the cache, and the list being fetched with it.
    server.use(
      rest.get('/api/events', async () => {
        await delay(50);
        return okReply(['an event']);
      }),
    );
    meReturns(() => failReply(401, { message: 'Not logged in' }));
    refreshReturns(401);
    const key = ['events', 'list', { page: 1 }];
    const listLoading = queryClient.fetchQuery({
      queryKey: key,
      queryFn: async () => (await http.get('/events')).data,
    });

    await loadSession();
    await listLoading.catch(() => {});

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
    expect(queryClient.getQueryData(key)).toBeDefined();
  });

  it('logs the user out later if their session ends while they use the app', async () => {
    meReturns(() => okReply(user));
    await loadSession();
    queryClient.setQueryData(['bookings', 'list', 'all'], ['a booking']);

    server.use(rest.get('/api/bookings', () => failReply(401, { message: 'Token expired' })));
    refreshReturns(401);
    await http.get('/bookings').catch(() => {});

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
    expect(queryClient.getQueryData(['bookings', 'list', 'all'])).toBeUndefined();
  });
});

describe('clearSession', () => {
  it('removes the user and every cached reply', () => {
    useAuthStore.getState().setUser(user);
    queryClient.setQueryData(['bookings', 'list', 'all'], ['a booking']);
    queryClient.setQueryData(['events', 'list', { page: 1 }], ['an event']);

    clearSession();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('works with the app-wide query client', () => {
    expect(queryClient).toBeInstanceOf(QueryClient);
  });
});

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

// The start-up check (GET /api/auth/session): 200 with the user, or with
// no user for a guest; 401 only for an old access token of a live session.
const sessionReturns = (...replies: Array<() => Response>) => {
  let call = 0;
  server.use(rest.get('/api/auth/session', () => replies[Math.min(call++, replies.length - 1)]!()));
};
const signedInAs = (who: typeof user | null) => () => okReply({ user: who });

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
  it('stores the user when the session check answers', async () => {
    sessionReturns(signedInAs(user));

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user, status: 'ready' });
  });

  it('refreshes an old access token and then stores the user', async () => {
    sessionReturns(() => failReply(401, { message: 'Token expired' }), signedInAs(user));
    refreshReturns(200);

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user, status: 'ready' });
  });

  it('makes the visitor a guest when there is no session, with no failing request', async () => {
    // Audit problem 20: a guest's first load used to make two (a 401 from
    // /me, then a 401 from the refresh it set off).
    sessionReturns(signedInAs(null));
    let refreshes = 0;
    server.use(
      rest.post('/api/auth/refresh', () => {
        refreshes += 1;
        return failReply(401, { message: 'Session ended' });
      }),
    );

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
    expect(refreshes).toBe(0);
  });

  it('makes the visitor a guest when an old token cannot be refreshed', async () => {
    sessionReturns(() => failReply(401, { message: 'Token expired' }));
    refreshReturns(401);

    await loadSession();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
  });

  it('makes the visitor a guest when the server cannot be reached', async () => {
    sessionReturns(() => HttpResponse.error());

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
    sessionReturns(() => failReply(401, { message: 'Not logged in' }));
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
    sessionReturns(signedInAs(user));
    await loadSession();
    queryClient.setQueryData(['bookings', 'list', 'all'], ['a booking']);

    server.use(rest.get('/api/bookings/me', () => failReply(401, { message: 'Token expired' })));
    refreshReturns(401);
    await http.get('/bookings/me').catch(() => {});

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'ready' });
    expect(queryClient.getQueryData(['bookings', 'list', 'all'])).toBeUndefined();
  });
});

// The check is slow and the activation link isn't: someone can sign in while
// it is still running. Its late answer is then about the past.
describe('loadSession, when someone signs in while it is checking', () => {
  const signedIn = makeUser({ id: 'user-2', name: 'Nina Newbie' });
  const bookings = ['bookings', 'list', 'all'];

  const held = () => {
    let release!: () => void;
    const until = new Promise<void>((resolve) => (release = resolve));
    return { until, release };
  };

  const signInNow = () => {
    useAuthStore.getState().setUser(signedIn);
    queryClient.setQueryData(bookings, ['a booking']);
  };

  const expectStillSignedIn = () => {
    expect(useAuthStore.getState()).toMatchObject({ user: signedIn, status: 'ready' });
    expect(queryClient.getQueryData(bookings)).toBeDefined();
  };

  it('does not log them out when it finds no session', async () => {
    const answer = held();
    sessionReturns(() => failReply(401, { message: 'Not logged in' }));
    server.use(
      rest.post('/api/auth/refresh', async () => {
        await answer.until;
        return failReply(401, { message: 'Session ended' });
      }),
    );

    const checking = loadSession();
    signInNow();
    answer.release();
    await checking;

    expectStillSignedIn();
  });

  it('does not log them out when the server cannot be reached', async () => {
    const answer = held();
    server.use(
      rest.get('/api/auth/session', async () => {
        await answer.until;
        return HttpResponse.error();
      }),
    );

    const checking = loadSession();
    signInNow();
    answer.release();
    await checking;

    expectStillSignedIn();
  });

  it('does not put an older account back', async () => {
    const answer = held();
    server.use(
      rest.get('/api/auth/session', async () => {
        await answer.until;
        return okReply({ user });
      }),
    );

    const checking = loadSession();
    signInNow();
    answer.release();
    await checking;

    expectStillSignedIn();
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

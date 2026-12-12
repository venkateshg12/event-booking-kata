import { delay, http as rest } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { failReply, okReply } from '@/test/envelope';
import { server } from '@/test/server';

import { http, onSessionExpired } from './http';

// Counts calls to /api/auth/refresh and lets a test choose its answer.
const refreshReturns = (status: 200 | 401, wait = 0) => {
  const calls = { count: 0 };
  server.use(
    rest.post('/api/auth/refresh', async () => {
      calls.count += 1;
      await delay(wait);
      return status === 200 ? okReply(null) : failReply(401, { message: 'Session ended' });
    }),
  );
  return calls;
};

// A protected endpoint that says 401 until the session is refreshed.
const protectedEndpoint = (path: string, isRefreshed: () => boolean) => {
  const calls = { count: 0 };
  server.use(
    rest.get(`/api${path}`, () => {
      calls.count += 1;
      return isRefreshed() ? okReply({ path }) : failReply(401, { message: 'Token expired' });
    }),
  );
  return calls;
};

afterEach(() => {
  onSessionExpired(() => {});
});

describe('http', () => {
  it('sends requests to /api', async () => {
    server.use(rest.get('/api/health', () => okReply('ok')));

    const res = await http.get('/health');

    expect(res.data.data).toBe('ok');
  });

  it('refreshes once after a 401 and retries the request', async () => {
    const refresh = refreshReturns(200);
    const bookings = protectedEndpoint('/bookings', () => refresh.count > 0);

    const res = await http.get('/bookings');

    expect(res.data.data).toEqual({ path: '/bookings' });
    expect(refresh.count).toBe(1);
    expect(bookings.count).toBe(2);
  });

  it('makes requests that fail together share one refresh', async () => {
    const refresh = refreshReturns(200, 30);
    const refreshed = () => refresh.count > 0;
    protectedEndpoint('/bookings', refreshed);
    protectedEndpoint('/auth/me', refreshed);
    protectedEndpoint('/admin/stats', refreshed);

    const replies = await Promise.all([
      http.get('/bookings'),
      http.get('/auth/me'),
      http.get('/admin/stats'),
    ]);

    expect(replies.map((res) => res.data.data.path)).toEqual([
      '/bookings',
      '/auth/me',
      '/admin/stats',
    ]);
    expect(refresh.count).toBe(1);
  });

  it.each([
    '/auth/login',
    '/auth/register',
    '/auth/google',
    '/auth/password/reset/some-token',
    '/auth/verify/some-token',
  ])('never refreshes after a 401 from %s (wrong details, not an old token)', async (path) => {
    const refresh = refreshReturns(200);
    server.use(
      rest.post(`/api${path}`, () => failReply(401, { message: 'Invalid email or password' })),
    );

    await expect(http.post(path)).rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh.count).toBe(0);
  });

  it('does not retry a second time when the retried request is also 401', async () => {
    const refresh = refreshReturns(200);
    const bookings = protectedEndpoint('/bookings', () => false);

    await expect(http.get('/bookings')).rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh.count).toBe(1);
    expect(bookings.count).toBe(2);
  });

  it('reports a dead session when the refresh fails', async () => {
    refreshReturns(401);
    protectedEndpoint('/bookings', () => false);
    const expired = vi.fn();
    onSessionExpired(expired);

    await expect(http.get('/bookings')).rejects.toMatchObject({ response: { status: 401 } });
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('reports a dead session only once when several requests were waiting', async () => {
    refreshReturns(401, 30);
    protectedEndpoint('/bookings', () => false);
    protectedEndpoint('/auth/me', () => false);
    const expired = vi.fn();
    onSessionExpired(expired);

    const results = await Promise.allSettled([http.get('/bookings'), http.get('/auth/me')]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('does not refresh for errors other than 401', async () => {
    const refresh = refreshReturns(200);
    server.use(rest.get('/api/events', () => failReply(500, { message: 'Boom' })));

    await expect(http.get('/events')).rejects.toMatchObject({ response: { status: 500 } });
    expect(refresh.count).toBe(0);
  });
});

describe('http: 429', () => {
  it('does not refresh or retry when a limit is reached', async () => {
    const refresh = refreshReturns(200);
    const calls = { count: 0 };
    server.use(
      rest.get('/api/limited', () => {
        calls.count += 1;
        return failReply(429, {
          message: 'Too many attempts. Try again in 1 minute.',
          code: 'RATE_LIMITED',
        });
      }),
    );

    await expect(http.get('/limited')).rejects.toMatchObject({ response: { status: 429 } });

    expect(refresh.count).toBe(0);
    expect(calls.count).toBe(1);
  });
});

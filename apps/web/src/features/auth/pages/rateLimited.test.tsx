import { screen, waitFor } from '@testing-library/react';
import { http as rest } from 'msw';
import { describe, expect, it } from 'vitest';

import { failReply } from '@/test/envelope';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';
import { server } from '@/test/server';

// The API's reply when a limit is reached (backend/rate-limiting §4): 429, Retry-After,
// and the usual envelope with code RATE_LIMITED.
const MESSAGE = 'Too many attempts. Try again in 12 minutes.';
const limited = () => {
  const reply = failReply(429, { message: MESSAGE, code: 'RATE_LIMITED' });
  reply.headers.set('Retry-After', '720');
  return reply;
};

// Counts refreshes: a 429 must never start one (only a 401 does).
const countRefreshes = () => {
  const calls = { count: 0 };
  server.use(
    rest.post('/api/auth/refresh', () => {
      calls.count += 1;
      return failReply(401, { message: 'No session' });
    }),
  );
  return calls;
};

// Each form shows the server's message under the form, like its other
// errors, and not in a popup: the user should see it next to what they tried.
describe('a form that reached its limit (429)', () => {
  it.each([
    {
      page: 'login',
      route: '/login',
      heading: 'Log in',
      path: '/api/auth/login',
      fill: async (user: ReturnType<typeof renderApp>['user']) => {
        await user.type(screen.getByLabelText('Email'), 'asha@example.com');
        await user.type(screen.getByLabelText('Password'), 'wrong-pass');
      },
      button: 'Log in',
    },
    {
      page: 'register',
      route: '/register',
      heading: 'Create your account',
      path: '/api/auth/register',
      fill: async (user: ReturnType<typeof renderApp>['user']) => {
        await user.type(screen.getByLabelText('Name'), 'Asha Rao');
        await user.type(screen.getByLabelText('Email'), 'asha@example.com');
        await user.type(screen.getByLabelText('Password'), 'secret-pass');
        await user.type(screen.getByLabelText('Confirm password'), 'secret-pass');
      },
      button: 'Create account',
    },
    {
      page: 'forgot password',
      route: '/forgot-password',
      heading: 'Reset your password',
      path: '/api/auth/password/forgot',
      fill: async (user: ReturnType<typeof renderApp>['user']) => {
        await user.type(screen.getByLabelText('Email'), 'asha@example.com');
      },
      button: 'Send reset link',
    },
  ])('$page shows the message under the form, not in a popup', async (form) => {
    const sent = recordPosts(form.path, limited);
    const refreshes = countRefreshes();
    const { user } = renderApp({ route: form.route });
    await screen.findByRole('heading', { level: 1, name: form.heading });
    const before = refreshes.count; // the start-up session check may refresh once

    await form.fill(user);
    await user.click(screen.getByRole('button', { name: form.button }));

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGE);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent).toHaveLength(1); // not retried
    expect(refreshes.count).toBe(before);
  });

  it('clears the message when the form is sent again', async () => {
    let calls = 0;
    recordPosts('/api/auth/password/forgot', () =>
      ++calls === 1 ? limited() : failReply(500, { message: 'Internal' }),
    );
    const { user } = renderApp({ route: '/forgot-password' });
    await screen.findByRole('heading', { level: 1, name: 'Reset your password' });
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    await screen.findByRole('dialog', { name: 'Could not send the link' });
    await waitFor(() => expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument());
  });
});

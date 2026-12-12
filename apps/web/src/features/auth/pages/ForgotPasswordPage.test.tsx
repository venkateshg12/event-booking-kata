import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { failReply, okReply } from '@/test/envelope';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';

// The API gives the same reply for every email (it never says which exist).
const sameReply = () =>
  okReply({ message: 'If an account with that email exists, we have sent a reset link.' });

const openForgot = async () => {
  const result = renderApp({ route: '/forgot-password' });
  await screen.findByRole('heading', { level: 1, name: 'Reset your password' });
  return result;
};

describe('ForgotPasswordPage', () => {
  it.each([
    ['an email that has an account', 'asha@example.com'],
    ['an email that has no account', 'nobody@example.com'],
  ])('shows the same "Check your email" popup for %s', async (_case, email) => {
    const sent = recordPosts('/api/auth/password/forgot', sameReply);
    const { user, url } = await openForgot();

    await user.type(screen.getByLabelText('Email'), email);
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Check your email' }));
    expect(
      popup.getByText(
        'If an account with that email exists, we have sent a reset link. Check your spam folder too.',
      ),
    ).toBeVisible();
    expect(sent).toEqual([{ email }]);

    await user.click(popup.getByRole('button', { name: 'Back to login' }));
    await waitFor(() => expect(url()).toBe('/login'));
  });

  it('checks the email before sending', async () => {
    const sent = recordPosts('/api/auth/password/forgot', sameReply);
    const { user } = await openForgot();

    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText('Enter a valid email address')).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  it('shows an error popup when the server fails', async () => {
    recordPosts('/api/auth/password/forgot', () => failReply(500, { message: 'Internal' }));
    const { user } = await openForgot();

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByRole('dialog', { name: 'Could not send the link' })).toBeVisible();
  });

  it('links back to login', async () => {
    await openForgot();

    expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
  });
});

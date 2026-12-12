import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { failReply, okReply } from '@/test/envelope';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';

const PATH = '/api/auth/password/reset/reset-token';

const openReset = async () => {
  const result = renderApp({ route: '/password/reset/reset-token' });
  await screen.findByRole('heading', { level: 1, name: 'Choose a new password' });
  return result;
};

const choose = async (
  user: ReturnType<typeof renderApp>['user'],
  password: string,
  confirm: string,
) => {
  await user.type(screen.getByLabelText('New password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirm);
  await user.click(screen.getByRole('button', { name: 'Save password' }));
};

describe('ResetPasswordPage', () => {
  it('checks the two passwords match, in the browser, before sending anything', async () => {
    const sent = recordPosts(PATH, () => okReply({ message: 'ok' }));
    const { user } = await openReset();

    await choose(user, 'new-secret-1', 'new-secret-2');

    const confirm = screen.getByLabelText('Confirm password');
    await waitFor(() => expect(confirm).toHaveAccessibleDescription(/Passwords do not match/));
    expect(sent).toHaveLength(0);
  });

  it('checks the password rules', async () => {
    const { user } = await openReset();

    await choose(user, 'short', 'short');

    expect(await screen.findByText('Password must be at least 8 characters long')).toBeVisible();
  });

  it('sends only the new password, then says it changed with a way to log in', async () => {
    const sent = recordPosts(PATH, () =>
      okReply({ message: 'Password reset successful. Please log in.' }),
    );
    const { user, url } = await openReset();

    await choose(user, 'new-secret-1', 'new-secret-1');

    const popup = within(await screen.findByRole('dialog', { name: 'Password changed' }));
    expect(popup.getByText(/logged out on every other device/i)).toBeVisible();
    expect(sent).toEqual([{ password: 'new-secret-1' }]);

    await user.click(popup.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(url()).toBe('/login'));
  });

  it('explains an expired or used link, with a way to ask for a new one (400)', async () => {
    recordPosts(PATH, () => failReply(400, { message: 'This link is invalid or has expired' }));
    const { user } = await openReset();

    await choose(user, 'new-secret-1', 'new-secret-1');

    expect(await screen.findByText('This link is invalid or has expired')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('helps password managers suggest a new password', async () => {
    await openReset();

    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
  });
});

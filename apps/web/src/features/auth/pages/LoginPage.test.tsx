import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAuthStore } from '@/features/auth';
import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';

const asha = makeUser();

const openLogin = async (route = '/login') => {
  const result = renderApp({ route });
  await screen.findByRole('heading', { level: 1, name: 'Log in' });
  return result;
};

const logIn = async (user: ReturnType<typeof renderApp>['user'], password = 'secret-pass') => {
  await user.type(screen.getByLabelText('Email'), 'asha@example.com');
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
};

describe('LoginPage', () => {
  it('logs in and goes to the events page', async () => {
    const sent = recordPosts('/api/auth/login', () => okReply(asha));
    const { user, url } = await openLogin();

    await logIn(user);

    await waitFor(() => expect(url()).toBe('/events'));
    expect(useAuthStore.getState().user).toEqual(asha);
    expect(sent).toEqual([{ email: 'asha@example.com', password: 'secret-pass' }]);
  });

  it('goes back to the page the user came from', async () => {
    recordPosts('/api/auth/login', () => okReply(asha));
    const { user, url } = await openLogin('/login?redirect=%2Fbookings%3Ftab%3Dpast');

    await logIn(user);

    await waitFor(() => expect(url()).toBe('/bookings?tab=past'));
    expect(await screen.findByRole('heading', { level: 1, name: 'My bookings' })).toBeVisible();
  });

  it('never goes to another website after logging in', async () => {
    recordPosts('/api/auth/login', () => okReply(asha));
    const { user, url } = await openLogin('/login?redirect=https%3A%2F%2Fevil.com');

    await logIn(user);

    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('shows one message for a wrong email or password, never which one (401)', async () => {
    recordPosts('/api/auth/login', () => failReply(401, { message: 'Invalid email or password' }));
    const { user } = await openLogin();

    await logIn(user, 'wrong-pass');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Password')).not.toHaveAttribute('aria-invalid', 'true');
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('explains activation in a popup when the account is not activated yet (403)', async () => {
    recordPosts('/api/auth/login', () =>
      failReply(403, {
        message: 'Please activate your account. We have emailed you a new link.',
        code: 'EMAIL_NOT_VERIFIED',
      }),
    );
    const { user, url } = await openLogin();

    await logIn(user);

    const popup = within(await screen.findByRole('dialog', { name: 'Activate your account' }));
    expect(
      popup.getByText('Please activate your account. We have emailed you a new link.'),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(popup.getByRole('button', { name: 'OK' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(url()).toBe('/login');
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('checks the fields before sending', async () => {
    const sent = recordPosts('/api/auth/login');
    const { user } = await openLogin();

    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('Enter a valid email address')).toBeVisible();
    expect(screen.getByText('Password is required')).toBeVisible();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(sent).toHaveLength(0);
  });

  it('can show the password while typing it', async () => {
    const { user } = await openLogin();
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));

    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeVisible();
  });

  it('helps password managers fill the form', async () => {
    await openLogin();

    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
  });

  it('links to forgot password and to sign up, keeping the redirect', async () => {
    await openLogin('/login?redirect=%2Fbookings');

    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register?redirect=%2Fbookings',
    );
  });

  it('shows no Google button when no Google client ID is set', async () => {
    await openLogin();

    expect(screen.queryByTestId('google-button')).not.toBeInTheDocument();
  });
});

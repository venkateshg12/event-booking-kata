import { screen, waitFor, within } from '@testing-library/react';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';

import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';

const fill = async (
  user: ReturnType<typeof renderApp>['user'],
  values: { name?: string; email?: string; password?: string; confirm?: string },
) => {
  if (values.name) await user.type(screen.getByLabelText('Name'), values.name);
  if (values.email) await user.type(screen.getByLabelText('Email'), values.email);
  if (values.password) await user.type(screen.getByLabelText('Password'), values.password);
  if (values.confirm) await user.type(screen.getByLabelText('Confirm password'), values.confirm);
};

const valid = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret-pass',
  confirm: 'secret-pass',
};

const openRegister = async (route = '/register') => {
  const result = renderApp({ route });
  await screen.findByRole('heading', { level: 1, name: 'Create your account' });
  return result;
};

describe('RegisterPage', () => {
  it('shows an error under every field that is wrong, and sends nothing', async () => {
    const sent = recordPosts('/api/auth/register');
    const { user } = await openRegister();

    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your name')).toBeVisible();
    expect(screen.getByText('Enter a valid email address')).toBeVisible();
    expect(screen.getByText('Password must be at least 8 characters long')).toBeVisible();
    expect(screen.getByText('Confirm your password')).toBeVisible();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(sent).toHaveLength(0);
  });

  it('checks a field as soon as the user leaves it', async () => {
    const { user } = await openRegister();

    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.tab();

    expect(await screen.findByText('Enter a valid email address')).toBeVisible();
  });

  it('says when the two passwords differ', async () => {
    const { user } = await openRegister();

    await fill(user, { ...valid, confirm: 'other-pass' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Passwords do not match')).toBeVisible();
  });

  it('shows a hint for the password', async () => {
    await openRegister();

    expect(screen.getByText('At least 8 characters')).toBeVisible();
  });

  it('sends the details, then shows "Check your email" with a way to log in', async () => {
    const sent = recordPosts('/api/auth/register', () => okReply(makeUser(), { status: 201 }));
    const { user, url } = await openRegister();

    await fill(user, { ...valid, email: '  Asha@Example.com ' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Check your email' }));
    expect(popup.getByText(/sent you an activation link/i)).toBeVisible();
    expect(sent).toEqual([
      {
        name: 'Asha Rao',
        email: 'asha@example.com',
        password: 'secret-pass',
        confirmPassword: 'secret-pass',
      },
    ]);

    await user.click(popup.getByRole('button', { name: 'Go to login' }));
    await waitFor(() => expect(url()).toBe('/login'));
  });

  it('keeps the page the user came from, for after they log in', async () => {
    recordPosts('/api/auth/register', () => okReply(makeUser(), { status: 201 }));
    const { user, url } = await openRegister('/register?redirect=%2Fevents%2Fevent-1%3Fbook%3D1');

    await fill(user, valid);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await user.click(await screen.findByRole('button', { name: 'Go to login' }));

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fevents%2Fevent-1%3Fbook%3D1'));
  });

  it('shows "Email is already registered" under the email field (409)', async () => {
    recordPosts('/api/auth/register', () =>
      failReply(409, { message: 'Email is already registered' }),
    );
    const { user } = await openRegister();

    await fill(user, valid);
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(email).toHaveAccessibleDescription(/Email is already registered/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('puts server field errors under their fields (400)', async () => {
    recordPosts('/api/auth/register', () =>
      failReply(400, { message: 'Name is too long', field: 'name' }),
    );
    const { user } = await openRegister();

    await fill(user, valid);
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Name')).toHaveAccessibleDescription(/Name is too long/),
    );
  });

  it('shows an error popup when something else goes wrong', async () => {
    recordPosts('/api/auth/register', () => failReply(500, { message: 'Internal' }));
    const { user } = await openRegister();

    await fill(user, valid);
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Could not sign up' }));
    expect(popup.getByText('Something went wrong. Please try again.')).toBeVisible();
  });

  it('disables the button while sending', async () => {
    recordPosts('/api/auth/register', async () => {
      await delay(100);
      return okReply(makeUser(), { status: 201 });
    });
    const { user } = await openRegister();

    await fill(user, valid);
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('button', { name: 'Creating account…' })).toBeDisabled();
  });

  it('links to login, keeping the page the user came from', async () => {
    await openRegister('/register?redirect=%2Fbookings');

    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fbookings',
    );
  });
});

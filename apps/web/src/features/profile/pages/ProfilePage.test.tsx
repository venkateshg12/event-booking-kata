import type { PublicUser } from '@event-booking/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

const asha = makeUser();

const open = async (user: PublicUser = asha) => {
  const result = renderApp({ route: '/profile', signedIn: user });
  await screen.findByRole('heading', { level: 1, name: 'Profile' });
  return result;
};

// Records what each form sends.
function fakeProfileApi(passwordReply: () => Response = () => okReply(null)) {
  const sent = { names: [] as unknown[], passwords: [] as unknown[] };
  server.use(
    http.patch('/api/auth/me', async ({ request }) => {
      const body = (await request.json()) as { name: string };
      sent.names.push(body);
      return okReply({ ...asha, name: body.name });
    }),
    http.post('/api/auth/password/change', async ({ request }) => {
      sent.passwords.push(await request.json());
      return passwordReply();
    }),
  );
  return sent;
}

const fill = async (
  user: ReturnType<typeof renderApp>['user'],
  values: { current: string; next: string; confirm: string },
) => {
  await user.type(screen.getByLabelText('Current password'), values.current);
  await user.type(screen.getByLabelText('New password'), values.next);
  await user.type(screen.getByLabelText('Confirm new password'), values.confirm);
  await user.click(screen.getByRole('button', { name: 'Change password' }));
};
const good = { current: 'secret123', next: 'brand-new-secret', confirm: 'brand-new-secret' };

describe('ProfilePage', () => {
  it('sends a guest to log in', async () => {
    const { url } = renderApp({ route: '/profile' });

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fprofile'));
  });

  it('shows the name, email and the month they joined', async () => {
    await open();
    const details = within(screen.getByRole('region', { name: 'Your details' }));

    expect(details.getByText('Asha Rao')).toBeVisible();
    expect(details.getByText('asha@example.com')).toBeVisible();
    expect(details.getByText('Member since Dec 2026')).toBeVisible();
    expect(details.queryByText('Admin')).not.toBeInTheDocument();
  });

  it('marks an admin', async () => {
    await open(makeUser({ role: 'ADMIN' }));

    expect(
      within(screen.getByRole('region', { name: 'Your details' })).getByText('Admin'),
    ).toBeVisible();
  });

  it('is reached from the account menu', async () => {
    const { user, url } = renderApp({ route: '/events', signedIn: asha });
    await user.click(await screen.findByRole('button', { name: /^Account menu for / }));

    await user.click(await screen.findByRole('menuitem', { name: 'Profile' }));

    await waitFor(() => expect(url()).toBe('/profile'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  });
});

describe('ProfilePage: name', () => {
  it('saves the new name, says so, and the top bar shows it', async () => {
    const sent = fakeProfileApi();
    const { user } = await open();
    const box = screen.getByLabelText('Name');
    expect(box).toHaveValue('Asha Rao');

    await user.clear(box);
    await user.type(box, '  Meera Iyer ');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Name updated')).toBeVisible();
    expect(sent.names).toEqual([{ name: 'Meera Iyer' }]);
    expect(
      screen.getByRole('button', { name: 'Account menu for Meera Iyer, MI' }),
    ).toBeInTheDocument();
  });

  it('asks for a name, and sends nothing without one', async () => {
    const sent = fakeProfileApi();
    const { user } = await open();

    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Enter your name')).toBeVisible();
    expect(sent.names).toEqual([]);
  });
});

describe('ProfilePage: password', () => {
  it('changes it, says other devices were logged out, and empties the boxes', async () => {
    const sent = fakeProfileApi();
    const { user } = await open();

    await fill(user, good);

    expect(
      await screen.findByText('Password changed. Other devices were logged out.'),
    ).toBeVisible();
    expect(sent.passwords).toEqual([
      { currentPassword: 'secret123', password: 'brand-new-secret' },
    ]);
    await waitFor(() => expect(screen.getByLabelText('Current password')).toHaveValue(''));
    expect(screen.getByLabelText('New password')).toHaveValue('');
  });

  it('puts a wrong current password under that box', async () => {
    fakeProfileApi(() =>
      failReply(400, { field: 'currentPassword', message: 'Wrong current password' }),
    );
    const { user } = await open();

    await fill(user, good);

    expect(await screen.findByText('Wrong current password')).toBeVisible();
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      'Wrong current password',
    );
  });

  it('says how long to wait after too many tries', async () => {
    fakeProfileApi(() =>
      failReply(429, { message: 'Too many attempts. Try again in 15 minutes.' }),
    );
    const { user } = await open();

    await fill(user, good);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again in 15 minutes.',
    );
  });

  it('checks the two new passwords match before sending', async () => {
    const sent = fakeProfileApi();
    const { user } = await open();

    await fill(user, { ...good, confirm: 'something-else' });

    expect(await screen.findByText('Passwords do not match')).toBeVisible();
    expect(sent.passwords).toEqual([]);
  });

  it('shows a Google-only account what to do instead of the form', async () => {
    await open(makeUser({ hasPassword: false }));

    expect(screen.getByText(/You sign in with Google\./)).toHaveTextContent(
      'You sign in with Google. To add a password, log out and use Forgot password on the login page.',
    );
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });
});

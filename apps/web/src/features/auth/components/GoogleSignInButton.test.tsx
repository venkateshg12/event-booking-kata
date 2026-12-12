import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '@/features/auth';
import { failReply, okReply } from '@/test/envelope';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { recordPosts } from '@/test/requests';

const asha = makeUser();

// A stand-in for Google's script: keeps the callback so a test can "sign in".
const fakeGoogle = () => {
  let callback: ((response: { credential: string }) => void) | undefined;
  window.google = {
    accounts: {
      id: {
        initialize: vi.fn((options: { callback: typeof callback }) => {
          callback = options.callback;
        }),
        renderButton: vi.fn(),
      },
    },
  };
  return { signIn: (credential: string) => act(() => callback?.({ credential })) };
};

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.google;
});

describe('GoogleSignInButton', () => {
  it('signs in with the token Google gives, then goes back where the user came from', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');
    const google = fakeGoogle();
    const sent = recordPosts('/api/auth/google', () => okReply(asha));
    const { url } = renderApp({ route: '/login?redirect=%2Fbookings' });

    expect(await screen.findByTestId('google-button')).toBeInTheDocument();
    await waitFor(() => expect(window.google?.accounts.id.renderButton).toHaveBeenCalled());
    google.signIn('google-id-token');

    await waitFor(() => expect(url()).toBe('/bookings'));
    expect(sent).toEqual([{ credential: 'google-id-token' }]);
    expect(useAuthStore.getState().user).toEqual(asha);
  });

  it('says so when Google sign-in fails', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');
    const google = fakeGoogle();
    recordPosts('/api/auth/google', () => failReply(401, { message: 'Google sign-in failed' }));
    renderApp({ route: '/register' });

    await waitFor(() => expect(window.google?.accounts.id.renderButton).toHaveBeenCalled());
    google.signIn('bad-token');

    expect(await screen.findByText('Google sign-in failed. Please try again.')).toBeVisible();
  });

  it('is not shown on the register page without a Google client ID', async () => {
    renderApp({ route: '/register' });

    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(screen.queryByTestId('google-button')).not.toBeInTheDocument();
  });
});

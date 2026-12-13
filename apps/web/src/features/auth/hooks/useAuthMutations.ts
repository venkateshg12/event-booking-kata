import type { PublicUser } from '@event-booking/shared';
import { useMutation } from '@tanstack/react-query';

import { queryClient } from '@/lib/queryClient';

import {
  forgotPassword,
  googleLogin,
  login,
  register,
  resetPassword,
  verifyEmail,
} from '../api/auth.api';
import { afterStartUpCheck } from '../session/session';
import { useAuthStore } from '../store/auth.store';

// After any login: save the user and drop another account's private data.
// Public events stay cached (routing-and-auth §3).
function startSession(user: PublicUser) {
  for (const key of ['bookings', 'admin', 'profile'])
    queryClient.removeQueries({ queryKey: [key] });
  useAuthStore.getState().setUser(user);
}

export const useLogin = () => useMutation({ mutationFn: login, onSuccess: startSession });

export const useGoogleLogin = () =>
  useMutation({ mutationFn: googleLogin, onSuccess: startSession });

// The only sign-in that starts by itself, as the page opens, so it can run
// beside the start-up check. Login and Google wait behind GuestOnly's splash.
export const useVerifyEmail = () =>
  useMutation({
    mutationFn: async (token: string) => {
      await afterStartUpCheck();
      return verifyEmail(token);
    },
    onSuccess: startSession,
  });

export const useRegister = () => useMutation({ mutationFn: register });

export const useForgotPassword = () => useMutation({ mutationFn: forgotPassword });

export const useResetPassword = () => useMutation({ mutationFn: resetPassword });

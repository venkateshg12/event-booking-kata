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
import { useAuthStore } from '../store/auth.store';

// After any login: save the user and drop another account's private data.
// Public events stay cached (02 §3).
function startSession(user: PublicUser) {
  for (const key of ['bookings', 'admin', 'profile'])
    queryClient.removeQueries({ queryKey: [key] });
  useAuthStore.getState().setUser(user);
}

export const useLogin = () => useMutation({ mutationFn: login, onSuccess: startSession });

export const useGoogleLogin = () =>
  useMutation({ mutationFn: googleLogin, onSuccess: startSession });

export const useVerifyEmail = () =>
  useMutation({ mutationFn: verifyEmail, onSuccess: startSession });

export const useRegister = () => useMutation({ mutationFn: register });

export const useForgotPassword = () => useMutation({ mutationFn: forgotPassword });

export const useResetPassword = () => useMutation({ mutationFn: resetPassword });

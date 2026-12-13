import { useMutation } from '@tanstack/react-query';

import { useAuthStore } from '@/features/auth';

import { changePassword, updateName } from '../api/profile.api';

export const useUpdateName = () =>
  useMutation({
    mutationFn: updateName,
    onSuccess: (user) => {
      // A reply that arrives after logging out must not sign the person back in.
      if (useAuthStore.getState().user?.id === user.id) useAuthStore.getState().setUser(user);
    },
  });

export const useChangePassword = () => useMutation({ mutationFn: changePassword });

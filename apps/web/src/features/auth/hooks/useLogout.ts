import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { paths } from '@/app/router/paths';

import { logout } from '../api/auth.api';
import { clearSession } from '../session/session';

// Logs out, even if the server can't be reached: this tab forgets the user
// either way. Moves to the public events page first, so a login-only page
// never sends the user to the login form on the way out. `flushSync` draws
// the new page straight away; without it the router finishes in a React
// transition, after the user is already cleared.
export function useLogout() {
  const navigate = useNavigate();

  return useMutation({
    mutationFn: logout,
    onSettled: async () => {
      await navigate(paths.events, { replace: true, flushSync: true });
      clearSession();
    },
  });
}

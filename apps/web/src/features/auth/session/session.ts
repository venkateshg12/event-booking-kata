import { queryClient } from '@/lib/queryClient';
import { onSessionExpired } from '@/lib/http';

import { getMe } from '../api/auth.api';
import { useAuthStore } from '../store/auth.store';

// Logs out in this tab: the user and every cached reply go together, so the
// next person never sees the last one's bookings.
export function clearSession() {
  useAuthStore.getState().clearUser();
  queryClient.clear();
}

// Called once when the app starts. Public pages don't wait for it.
export async function loadSession() {
  // From now on, a session that can't be refreshed logs the user out.
  // A guest has nothing private to clear: wiping the cache would also drop
  // the public lists the page is loading at this very moment.
  onSessionExpired(() => {
    if (useAuthStore.getState().user) clearSession();
    else useAuthStore.getState().clearUser();
  });

  try {
    // An old access token is refreshed by the http interceptor first.
    useAuthStore.getState().setUser(await getMe());
  } catch {
    useAuthStore.getState().clearUser(); // no session, or no reply: a guest
  }
}

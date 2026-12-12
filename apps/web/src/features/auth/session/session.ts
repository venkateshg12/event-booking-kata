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
  let checking = true;
  // From now on, a session that can't be refreshed logs the user out.
  // A guest has nothing private to clear: wiping the cache would also drop
  // the public lists the page is loading at this very moment.
  onSessionExpired(() => {
    // The check's own refresh is not a session ending: its result says so below.
    if (checking) return;
    if (useAuthStore.getState().user) clearSession();
    else useAuthStore.getState().clearUser();
  });

  // Someone can sign in while this runs (the link in the activation email).
  // The answer is then about the past, so it is used only if nobody has.
  const unanswered = () => useAuthStore.getState().status === 'loading';

  try {
    // An old access token is refreshed by the http interceptor first.
    const me = await getMe();
    if (unanswered()) useAuthStore.getState().setUser(me);
  } catch {
    // No session, or no reply: a guest.
    if (unanswered()) useAuthStore.getState().clearUser();
  } finally {
    checking = false;
  }
}

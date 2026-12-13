import { queryClient } from '@/lib/queryClient';
import { onSessionExpired } from '@/lib/http';

import { getSessionUser } from '../api/auth.api';
import { useAuthStore } from '../store/auth.store';

// Logs out in this tab: the user and every cached reply go together, so the
// next person never sees the last one's bookings.
export function clearSession() {
  useAuthStore.getState().clearUser();
  queryClient.clear();
}

// The start-up check while it runs; done until it has been started.
let startUpCheck: Promise<void> = Promise.resolve();
// The longest a sign-in waits for it: a reply that never comes must not block.
const WAIT_AT_MOST_MS = 5_000;

// Called once when the app starts. Public pages don't wait for it.
export function loadSession() {
  startUpCheck = checkSession();
  return startUpCheck;
}

// For a sign-in that can run beside the check (the activation link). Waiting
// keeps the check's refresh from setting an older account's cookies over the
// new ones. Resolves when the check ends, however it ends, or after 5 seconds.
export const afterStartUpCheck = () =>
  Promise.race([
    startUpCheck,
    new Promise<void>((resolve) => setTimeout(resolve, WAIT_AT_MOST_MS)),
  ]);

async function checkSession() {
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

  // Someone can sign in while this runs (the activation link, once it has
  // waited long enough). The answer is then about the past, so it is used
  // only if nobody has.
  const unanswered = () => useAuthStore.getState().status === 'loading';

  try {
    // An old access token is refreshed by the http interceptor first.
    const user = await getSessionUser();
    if (unanswered()) {
      if (user) useAuthStore.getState().setUser(user);
      else useAuthStore.getState().clearUser();
    }
  } catch {
    // The session could not be refreshed, or no reply: a guest.
    if (unanswered()) useAuthStore.getState().clearUser();
  } finally {
    checking = false;
  }
}

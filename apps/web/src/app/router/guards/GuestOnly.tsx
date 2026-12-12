import { Navigate, Outlet, useSearchParams } from 'react-router';

import { Splash } from '@/components/common/Splash';
import { safeRedirect, useCurrentUser, useSessionStatus } from '@/features/auth';

// Login, register and the password pages. A logged-in user goes on to
// where they were heading, or to the events page.
export function GuestOnly() {
  const status = useSessionStatus();
  const user = useCurrentUser();
  const [searchParams] = useSearchParams();

  if (status === 'loading') return <Splash />;
  if (user) return <Navigate to={safeRedirect(searchParams.get('redirect'))} replace />;
  return <Outlet />;
}

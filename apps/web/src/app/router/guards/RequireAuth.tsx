import { Navigate, Outlet, useLocation } from 'react-router';

import { Splash } from '@/components/common/Splash';
import { useCurrentUser, useSessionStatus } from '@/features/auth';

import { paths } from '../paths';

// Login-only pages. Guests go to login, which brings them back here after.
export function RequireAuth() {
  const status = useSessionStatus();
  const user = useCurrentUser();
  const { pathname, search } = useLocation();

  if (status === 'loading') return <Splash />;
  if (!user) return <Navigate to={paths.login({ redirect: pathname + search })} replace />;
  return <Outlet />;
}

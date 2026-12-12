import { Navigate, Outlet } from 'react-router';

import { useIsAdmin } from '@/features/auth';

import { paths } from '../paths';

// Admin pages. Sits inside RequireAuth, so the user is known here.
// The API is the real lock: every admin call is checked on the server too.
export function RequireAdmin() {
  return useIsAdmin() ? <Outlet /> : <Navigate to={paths.events} replace />;
}

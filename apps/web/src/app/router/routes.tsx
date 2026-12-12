import { Navigate, type RouteObject } from 'react-router';

import { Splash } from '@/components/common/Splash';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/auth';
import { MyBookingsPage } from '@/features/bookings';
import { EventsPage } from '@/features/events';

import { NotFoundPage } from '../errors/NotFoundPage';
import { RouteErrorBoundary } from '../errors/RouteErrorBoundary';
import { AppLayout } from '../layouts/AppLayout';
import { AuthLayout } from '../layouts/AuthLayout';
import { RootLayout } from '../layouts/RootLayout';
import { GuestOnly } from './guards/GuestOnly';
import { RequireAdmin } from './guards/RequireAdmin';
import { RequireAuth } from './guards/RequireAuth';
import { paths } from './paths';

// Every route and its guard (docs/frontend/02-routing-and-auth.md §1).
// Kept apart from router.tsx so tests can render it in a memory router.
// Guards are layout routes without a path: pages never check roles.
export const routes: RouteObject[] = [
  {
    path: paths.home,
    Component: RootLayout,
    ErrorBoundary: RouteErrorBoundary,
    HydrateFallback: () => <Splash label="Loading" />,
    children: [
      { index: true, element: <Navigate to={paths.events} replace /> },

      {
        Component: AppLayout, // top bar
        children: [
          { path: 'events', Component: EventsPage }, // public (E12)
          {
            Component: RequireAuth,
            children: [
              { path: 'bookings', Component: MyBookingsPage },
              {
                Component: RequireAdmin,
                children: [
                  // Lazy, so guests and users never download admin code.
                  {
                    path: 'admin/events',
                    lazy: () => import('@/features/admin/pages/ManageEventsPage'),
                  },
                ],
              },
            ],
          },
          { path: '*', Component: NotFoundPage },
        ],
      },

      {
        Component: AuthLayout, // centred card, no top bar
        children: [
          // Everyone: a user logged in on another account still sees it work.
          { path: 'auth/verify/:token', Component: VerifyEmailPage },
          {
            Component: GuestOnly,
            children: [
              { path: 'login', Component: LoginPage },
              { path: 'register', Component: RegisterPage },
              { path: 'forgot-password', Component: ForgotPasswordPage },
              { path: 'password/reset/:token', Component: ResetPasswordPage },
            ],
          },
        ],
      },
    ],
  },
];

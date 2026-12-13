import { Navigate, type RouteObject } from 'react-router';

import { Splash } from '@/components/common/Splash';
import { MyBookingsPage } from '@/features/bookings';
import { EventDetailPage, EventsPage } from '@/features/events';

import { NotFoundPage } from '../errors/NotFoundPage';
import { RouteErrorBoundary } from '../errors/RouteErrorBoundary';
import { AppLayout } from '../layouts/AppLayout';
import { AuthLayout } from '../layouts/AuthLayout';
import { RootLayout } from '../layouts/RootLayout';
import { GuestOnly } from './guards/GuestOnly';
import { RequireAdmin } from './guards/RequireAdmin';
import { RequireAuth } from './guards/RequireAuth';
import { paths } from './paths';

// The auth pages load lazily too: most visits never open them, and they
// bring the form, popup and Google code with them.
const authPages = {
  LoginPage: () => import('@/features/auth/pages/LoginPage'),
  RegisterPage: () => import('@/features/auth/pages/RegisterPage'),
  ForgotPasswordPage: () => import('@/features/auth/pages/ForgotPasswordPage'),
  ResetPasswordPage: () => import('@/features/auth/pages/ResetPasswordPage'),
  VerifyEmailPage: () => import('@/features/auth/pages/VerifyEmailPage'),
};
const authPage =
  <Name extends keyof typeof authPages>(name: Name) =>
  async () => {
    const page = (await authPages[name]()) as Record<Name, RouteObject['Component']>;
    return { Component: page[name] };
  };

// Every route and its guard (docs/frontend/routing-and-auth.md §1).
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
          { path: 'events/:id', Component: EventDetailPage }, // public (E12)
          {
            Component: RequireAuth,
            children: [
              { path: 'bookings', Component: MyBookingsPage },
              { path: 'profile', lazy: () => import('@/features/profile/pages/ProfilePage') },
              {
                Component: RequireAdmin,
                children: [
                  // Lazy, so guests and users never download admin code.
                  {
                    path: 'admin/events',
                    lazy: () => import('@/features/admin/pages/ManageEventsPage'),
                  },
                  {
                    path: 'admin/stats',
                    lazy: () => import('@/features/admin/pages/AdminStatsPage'),
                  },
                ],
              },
            ],
          },
          // Public, and linked from Google's consent screen.
          { path: 'privacy', lazy: () => import('@/features/legal/pages/PrivacyPage') },
          { path: 'terms', lazy: () => import('@/features/legal/pages/TermsPage') },
          { path: '*', Component: NotFoundPage },
        ],
      },

      {
        Component: AuthLayout, // centred card, no top bar
        children: [
          // Everyone: a user logged in on another account still sees it work.
          { path: 'auth/verify/:token', lazy: authPage('VerifyEmailPage') },
          {
            Component: GuestOnly,
            children: [
              { path: 'login', lazy: authPage('LoginPage') },
              { path: 'register', lazy: authPage('RegisterPage') },
              { path: 'forgot-password', lazy: authPage('ForgotPasswordPage') },
              { path: 'password/reset/:token', lazy: authPage('ResetPasswordPage') },
            ],
          },
        ],
      },
    ],
  },
];

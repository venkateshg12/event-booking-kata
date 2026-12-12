import { Outlet, ScrollRestoration } from 'react-router';

import { Toaster } from '@/components/common/Toaster';

// Wraps every page: keeps the scroll position right on Back and Forward, and
// holds the one toast area, so a toast survives moving to another page.
export function RootLayout() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
      <Toaster />
    </>
  );
}

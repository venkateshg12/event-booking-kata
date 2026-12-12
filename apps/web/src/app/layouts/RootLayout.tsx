import { Outlet, ScrollRestoration } from 'react-router';

// Wraps every page: keeps the scroll position right on Back and Forward.
export function RootLayout() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  );
}

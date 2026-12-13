import { Link, Outlet } from 'react-router';

import { paths } from '../router/paths';

// Auth pages: no top bar, one centred card, the app name above it (DESIGN §4).
export function AuthLayout() {
  return (
    <main
      id="main"
      className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-12"
    >
      <Link to={paths.events} className="flex items-center gap-2 font-semibold text-foreground">
        <span className="size-2 rounded-full bg-indigo-600" aria-hidden />
        Event Booking
      </Link>
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
    </main>
  );
}

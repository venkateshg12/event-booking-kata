import { Link, Outlet } from 'react-router';

import { Brand } from '@/components/common/Brand';
import { LegalFooter } from './LegalFooter';

import { paths } from '../router/paths';

// Auth pages: no top bar, one centred card, the app name above it (DESIGN §4).
export function AuthLayout() {
  return (
    <main
      id="main"
      className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-12"
    >
      <Link
        to={paths.events}
        className="flex items-center gap-2 font-semibold text-foreground transition-opacity hover:opacity-80"
      >
        <Brand />
      </Link>
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
      <LegalFooter />
    </main>
  );
}

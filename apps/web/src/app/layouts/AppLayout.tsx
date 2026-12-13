import { Menu } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import { Brand } from '@/components/common/Brand';
import { LegalFooter } from './LegalFooter';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { UserMenu, useCurrentUser, useIsAdmin, useSessionStatus } from '@/features/auth';

import { paths } from '../router/paths';

type NavItem = { to: string; label: string };

// Which links a visitor sees (DESIGN §4). Admins also book (B3).
function useNavItems(): NavItem[] {
  const user = useCurrentUser();
  const isAdmin = useIsAdmin();
  return [
    { to: paths.events, label: 'Events' },
    ...(user ? [{ to: paths.bookings, label: 'My bookings' }] : []),
    ...(isAdmin
      ? [
          { to: paths.adminEvents, label: 'Manage events' },
          { to: paths.adminStats, label: 'Stats' },
        ]
      : []),
  ];
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'text-sm transition-colors hover:text-foreground',
    isActive ? 'font-medium text-foreground' : 'text-muted-foreground',
  );

// Log in / Sign up for guests, the account menu for users, a grey circle
// while the session is still loading (so "Log in" never flashes).
function AccountArea() {
  const status = useSessionStatus();
  const user = useCurrentUser();
  const { pathname, search } = useLocation();

  if (status === 'loading') return <Skeleton className="size-8 rounded-full" aria-hidden />;
  if (user) return <UserMenu user={user} />;
  return (
    <div className="flex items-center gap-2 max-[379px]:gap-0.5">
      <Button variant="ghost" className="max-[379px]:px-1.5" asChild>
        <Link to={paths.login({ redirect: pathname + search })}>Log in</Link>
      </Button>
      <Button className="max-[379px]:px-1.5" asChild>
        <Link to={paths.register()}>Sign up</Link>
      </Button>
    </div>
  );
}

function PhoneMenu({ items }: { items: NavItem[] }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription className="sr-only">Links to every page</SheetDescription>
        </SheetHeader>
        <nav aria-label="Phone menu" className="flex flex-col gap-1 px-4">
          {items.map((item) => (
            <SheetClose asChild key={item.to}>
              <NavLink to={item.to} className={(state) => cn(linkClass(state), 'py-2 text-base')}>
                {item.label}
              </NavLink>
            </SheetClose>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

// After moving to another page, focus its <h1> so screen readers announce it.
// Not on the first load: the browser starts at the top already. Comparing
// with the last path (not a "first run" flag) also holds under StrictMode,
// which runs the effect twice on the first load.
function useFocusTitleOnNavigate() {
  const { pathname } = useLocation();
  const last = useRef(pathname);

  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    document.querySelector<HTMLElement>('main h1')?.focus();
  }, [pathname]);
}

// Every page except the auth pages: the top bar, then the page.
export function AppLayout() {
  const items = useNavItems();
  useFocusTitleOnNavigate();

  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-lg bg-card px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b bg-card">
        {/* The guest bar is the widest: below 380px it sits closer, to fit 320px. */}
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 max-[379px]:gap-1 max-[379px]:px-2 sm:gap-6 sm:px-6">
          <PhoneMenu items={items} />
          <Link
            to={paths.events}
            className="flex items-center gap-2 font-semibold text-foreground transition-opacity hover:opacity-80 max-[379px]:gap-1.5 max-[379px]:text-sm"
          >
            <Brand />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} className={linkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 max-[379px]:gap-0.5 sm:gap-2">
            <ThemeToggle />
            <AccountArea />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      <LegalFooter />
    </>
  );
}

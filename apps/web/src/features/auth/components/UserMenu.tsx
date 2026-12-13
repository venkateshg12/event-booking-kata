import type { PublicUser } from '@event-booking/shared';
import { LogOut, User } from 'lucide-react';
import { Link } from 'react-router';

import { paths } from '@/app/router/paths';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { useLogout } from '../hooks/useLogout';

// "Asha Rao" → "AR".
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');

export function UserMenu({ user }: { user: PublicUser }) {
  const { mutate: logOut, isPending } = useLogout();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          // The visible letters end the name: axe (WCAG 2.5.3, label in name) wants them in it.
          aria-label={`Account menu for ${user.name}, ${initials(user.name)}`}
        >
          <Avatar>
            <AvatarFallback className="bg-indigo-100 dark:bg-indigo-950 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              {initials(user.name)}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col">
          <span className="font-medium text-foreground">{user.name}</span>
          <span className="text-xs font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={paths.profile}>
            <User aria-hidden />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isPending} onSelect={() => logOut()}>
          <LogOut aria-hidden />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

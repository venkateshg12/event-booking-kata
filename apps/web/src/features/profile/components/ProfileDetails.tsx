import type { PublicUser } from '@event-booking/shared';

import { formatMonthYear } from '@/utils/format/date';

import { ProfileCard } from './ProfileCard';

export function ProfileDetails({ user }: { user: PublicUser }) {
  return (
    <ProfileCard title="Your details" region>
      <div className="grid gap-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="min-w-0 wrap-anywhere">{user.name}</span>
          {user.role === 'ADMIN' && (
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              Admin
            </span>
          )}
        </p>
        <p className="text-sm wrap-anywhere text-muted-foreground">{user.email}</p>
        <p className="text-sm text-muted-foreground">
          Member since {formatMonthYear(user.createdAt)}
        </p>
      </div>
    </ProfileCard>
  );
}

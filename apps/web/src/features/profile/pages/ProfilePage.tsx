import { PageHeader } from '@/components/common/PageHeader';
import { useCurrentUser } from '@/features/auth';

import { ChangePasswordForm } from '../components/ChangePasswordForm';
import { NameForm } from '../components/NameForm';
import { ProfileDetails } from '../components/ProfileDetails';

// X5. Loaded lazily by the router: opened rarely. RequireAuth has checked the
// session; there is no user only for the moment of logging out.
export function Component() {
  const user = useCurrentUser();
  if (!user) return null;

  return (
    <div className="mx-auto grid w-full max-w-xl gap-6">
      <PageHeader title="Profile" />
      <ProfileDetails user={user} />
      <NameForm user={user} />
      <ChangePasswordForm user={user} />
    </div>
  );
}

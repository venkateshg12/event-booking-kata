import { Link, useLocation } from 'react-router';

import { PageTitle } from '@/components/common/PageTitle';
import { Button } from '@/components/ui/button';

import { paths } from '../router/paths';

// A logged-in user who is not an admin, on an admin page: say why, don't move them.
export function AdminsOnlyPage() {
  const { pathname } = useLocation();
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <PageTitle>Admins only</PageTitle>
      <p className="text-muted-foreground">
        {pathname === paths.adminStats
          ? 'Stats are only for admins.'
          : 'Manage events is only for admins.'}
      </p>
      <Button asChild>
        <Link to={paths.events}>Go to events</Link>
      </Button>
    </div>
  );
}

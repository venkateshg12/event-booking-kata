import { ChevronLeft } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';

import { paths } from '@/app/router/paths';

// "← All events". If the user came from the list, this goes Back, so the
// list comes back with its filters and page; otherwise it opens the list.
export function BackLink() {
  const navigate = useNavigate();
  const cameFromList = (useLocation().state as { fromList?: boolean } | null)?.fromList === true;

  return (
    <Link
      to={paths.events}
      className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      onClick={(event) => {
        if (!cameFromList) return;
        event.preventDefault();
        void navigate(-1);
      }}
    >
      <ChevronLeft className="size-4" aria-hidden />
      All events
    </Link>
  );
}

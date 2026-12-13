import { Link } from 'react-router';

import { PageTitle } from '@/components/common/PageTitle';
import { Button } from '@/components/ui/button';

import { paths } from '../router/paths';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <p className="text-6xl font-semibold tracking-tight text-muted-foreground" aria-hidden>
        404
      </p>
      <PageTitle>This page doesn&apos;t exist</PageTitle>
      <Button asChild>
        <Link to={paths.events}>Go to events</Link>
      </Button>
    </div>
  );
}

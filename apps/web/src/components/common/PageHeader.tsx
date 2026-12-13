import type { ReactNode } from 'react';

import { PageTitle } from './PageTitle';

// The page's <h1>, a line under it, and optionally one action on the right.
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        <PageTitle>{title}</PageTitle>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

import { Link, useRouteError } from 'react-router';

import { Button } from '@/components/ui/button';

import { paths } from '../router/paths';

// Shown when a page crashes while drawing, or a lazy page fails to download
// (usually because a new version was deployed). Reload fixes both.
export function RouteErrorBoundary() {
  const error = useRouteError();

  return (
    <main
      id="main"
      className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        Something went wrong
      </h1>
      <p className="text-sm text-muted-foreground">
        Please reload the page. If it keeps happening, try again later.
      </p>
      {import.meta.env.DEV && error instanceof Error && (
        <pre className="max-w-lg overflow-auto rounded-lg bg-muted p-3 text-left text-xs">
          {error.message}
        </pre>
      )}
      <div className="flex gap-2">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button variant="outline" asChild>
          <Link to={paths.events}>Go to events</Link>
        </Button>
      </div>
    </main>
  );
}

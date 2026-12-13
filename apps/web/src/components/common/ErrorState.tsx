import { AlertCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';

type Props = { title: string; message?: string; onRetry: () => void };

// A query failed: say so, and let the user try again.
export function ErrorState({ title, message, onRetry }: Props) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-16 text-center"
    >
      <AlertCircle className="size-10 text-red-600 dark:text-red-400" aria-hidden />
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {message && <p className="max-w-sm text-sm text-muted-foreground">{message}</p>}
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

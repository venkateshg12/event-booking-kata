import { AlertCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';

type Props = { title: string; message?: string; onRetry: () => void };

// A query failed: say so, and let the user try again.
export function ErrorState({ title, message, onRetry }: Props) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-2xl border bg-white px-6 py-16 text-center"
    >
      <AlertCircle className="size-10 text-red-600" aria-hidden />
      <h2 className="text-lg font-semibold text-zinc-900">{title}</h2>
      {message && <p className="max-w-sm text-sm text-zinc-500">{message}</p>}
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

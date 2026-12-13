import { Loader2 } from 'lucide-react';

import { FormAlert } from '@/components/common/FormAlert';
import { Button } from '@/components/ui/button';
import { toApiError } from '@/lib/apiError';

type Props = {
  shown: number;
  total: number;
  hasMore: boolean;
  loading: boolean;
  busy: boolean; // any request for this list is on its way
  error: unknown;
  onLoadMore: () => void;
};

// "Showing 10 of 23" and the button for the next page (B10).
export function LoadMore({ shown, total, hasMore, loading, busy, error, onLoadMore }: Props) {
  return (
    <div className="grid justify-items-center gap-2">
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        Showing {shown} of {total}
      </p>
      <FormAlert
        message={error ? `Couldn't load more bookings. ${toApiError(error).message}` : null}
      />
      {hasMore && (
        <Button variant="outline" disabled={busy} onClick={onLoadMore}>
          {loading && <Loader2 className="animate-spin" aria-hidden />}
          {loading ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </div>
  );
}

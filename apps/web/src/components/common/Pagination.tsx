import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { SAME_LIST } from '@/utils/navigation/sameList';

type Props = {
  page: number;
  totalPages: number;
  // The query string for another page, with the current filters kept.
  searchFor: (page: number) => string;
  onNavigate?: () => void; // e.g. to move focus to the results
};

// Prev · Page n of m · Next. Plain links, so they work with the URL.
export function Pagination({ page, totalPages, searchFor, onNavigate }: Props) {
  if (totalPages <= 1) return null;

  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-4">
      <div className="w-24">
        {page > 1 && (
          <Button variant="outline" asChild>
            <Link
              to={{ search: searchFor(page - 1) }}
              state={SAME_LIST}
              preventScrollReset
              onClick={onNavigate}
            >
              <ChevronLeft aria-hidden />
              Previous
            </Link>
          </Button>
        )}
      </div>
      <span className="text-sm text-muted-foreground tabular-nums">
        Page {page} of {totalPages}
      </span>
      <div className="flex w-24 justify-end">
        {page < totalPages && (
          <Button variant="outline" asChild>
            <Link
              to={{ search: searchFor(page + 1) }}
              state={SAME_LIST}
              preventScrollReset
              onClick={onNavigate}
            >
              Next
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        )}
      </div>
    </nav>
  );
}

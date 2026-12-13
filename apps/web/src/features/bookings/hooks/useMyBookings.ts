import type { BookingTab } from '@event-booking/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { bookingQueries } from '../api/bookings.queries';
import { bookingsInPages, pagesDisagree } from '../utils/bookingPages';

// The logged-in user's bookings in one tab, a page at a time (B10).
export function useMyBookings(tab: BookingTab) {
  const query = useInfiniteQuery(bookingQueries.list(tab));
  const { data, fetchNextPage, refetch } = query;
  const pages = data?.pages;
  const items = useMemo(() => pages && bookingsInPages(pages), [pages]);

  // Something changed on the server since the earlier pages were read: read
  // them all again, so none is repeated or skipped.
  const loadMore = async () => {
    const next = await fetchNextPage();
    if (next.data && pagesDisagree(next.data.pages)) await refetch();
  };

  return {
    items,
    total: pages?.at(-1)?.meta.total ?? 0,
    // Worth showing "Showing 10 of 23" and the button's place at all.
    paged: (pages?.length ?? 0) > 1 || !!query.hasNextPage,
    hasMore: query.hasNextPage,
    loadMore,
    loadingMore: query.isFetchingNextPage,
    loadMoreError: query.isFetchNextPageError ? query.error : null,
    busy: query.isFetching,
    // The page's four states. A failed "Load more" keeps the list on screen.
    state: {
      data: items,
      isPending: query.isPending,
      isError: query.isError && !query.isFetchNextPageError,
      error: query.error,
      refetch,
    },
  };
}

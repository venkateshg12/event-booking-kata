import type { BookingTab } from '@event-booking/shared';
import { infiniteQueryOptions } from '@tanstack/react-query';

import { bookingKeys } from '@/lib/queryKeys';

import { listMyBookings } from './bookings.api';

// Key + fetching function together (the keys live in lib/queryKeys). The data
// is every page loaded so far; a reload fetches all of them again.
export const bookingQueries = {
  list: (tab: BookingTab) =>
    infiniteQueryOptions({
      queryKey: bookingKeys.list(tab),
      queryFn: ({ pageParam }) => listMyBookings(tab, pageParam),
      initialPageParam: 1,
      getNextPageParam: ({ meta }) => (meta.page < meta.totalPages ? meta.page + 1 : undefined),
    }),
};

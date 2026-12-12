import type { BookingTab } from '@event-booking/shared';
import { queryOptions } from '@tanstack/react-query';

import { bookingKeys } from '@/lib/queryKeys';

import { listMyBookings } from './bookings.api';

// Key + fetching function together (the keys live in lib/queryKeys).
export const bookingQueries = {
  list: (tab: BookingTab) =>
    queryOptions({
      queryKey: bookingKeys.list(tab),
      queryFn: () => listMyBookings(tab),
    }),
};

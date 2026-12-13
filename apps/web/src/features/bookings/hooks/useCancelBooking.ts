import type { Page, PublicBooking } from '@event-booking/shared';
import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';

import { toApiError } from '@/lib/apiError';
import { adminKeys, bookingKeys, eventKeys } from '@/lib/queryKeys';

import { cancelBooking } from '../api/bookings.api';

// Cancel a booking, then reload what it changed (data-layer §4). The server's answer
// is written into every cached tab first, so the card turns Cancelled at once;
// the reload that follows then moves it to the right tab.
export function useCancelBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: cancelBooking,
    onSuccess: (booking) => {
      queryClient.setQueriesData<InfiniteData<Page<PublicBooking>>>(
        { queryKey: bookingKeys.lists() },
        (cached) =>
          cached?.pages && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => (item.id === booking.id ? booking : item)),
            })),
          },
      );
      void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
      // The seats are back on sale: cards and that event's page.
      void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(booking.event.id) });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all }); // an admin's sales
    },
    onError: (error) => {
      // Already cancelled, started, or gone: show the real state.
      const { status } = toApiError(error);
      if (status === 409 || status === 404) {
        void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
      }
    },
  });
}

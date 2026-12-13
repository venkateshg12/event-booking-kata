import { useMutation, useQueryClient } from '@tanstack/react-query';

import { toApiError } from '@/lib/apiError';
import { adminKeys, bookingKeys, eventKeys } from '@/lib/queryKeys';

import { bookTickets } from '../api/bookings.api';

// Book tickets, then reload what the booking changed (data-layer §4). No optimistic
// update: the server decides who gets the seats.
export function useBookTickets() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: bookTickets,
    onSuccess: (_booking, { eventId }) => {
      // Seats changed on cards and on the event page, and a booking exists now.
      void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(eventId) });
      void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all }); // an admin's sales
    },
    onError: (error, { eventId }) => {
      // Someone else took the seats, the event started, or it was deleted:
      // show the real state.
      const { status } = toApiError(error);
      if (status === 409 || status === 404) {
        void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
        void queryClient.invalidateQueries({ queryKey: eventKeys.detail(eventId) });
      }
    },
  });
}

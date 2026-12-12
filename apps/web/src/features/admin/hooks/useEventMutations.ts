import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { toApiError } from '@/lib/apiError';
import { adminKeys, bookingKeys, eventKeys } from '@/lib/queryKeys';

import { addSeats, createEvent, deleteEvent, updateEvent } from '../api/admin.api';
import { CODE_TAKEN } from '../schemas';

// An admin change the server refused because the event started (409) or is
// gone (404): show the real state everywhere (DESIGN §5.9). A used code is
// not one of these: the form shows it under the Code field.
export function reloadAfterRejection(queryClient: QueryClient, error: unknown) {
  const { status, message } = toApiError(error);
  const rejected = status === 404 || (status === 409 && message !== CODE_TAKEN);
  if (!rejected) return;
  void queryClient.invalidateQueries({ queryKey: eventKeys.all });
  void queryClient.invalidateQueries({ queryKey: adminKeys.all });
}

// Create an event: a new row in every list.
export function useCreateEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createEvent,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
    onError: (error) => reloadAfterRejection(queryClient, error),
  });
}

// Update an event: its name, venue and time show on lists, on its page and on booking cards.
export function useUpdateEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateEvent,
    onSuccess: (_event, { id }) => {
      void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
    onError: (error) => reloadAfterRejection(queryClient, error),
  });
}

// More seats: on cards, on the event page and in the admin tables.
export function useAddSeats() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: addSeats,
    onSuccess: (_event, { id }) => {
      void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
    onError: (error) => reloadAfterRejection(queryClient, error),
  });
}

// Delete an event: its confirmed bookings become cancelled (E8), and anyone
// on its page gets a fresh "not found".
export function useDeleteEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteEvent,
    onSuccess: (_result, id) => {
      void queryClient.invalidateQueries({ queryKey: eventKeys.lists() });
      queryClient.removeQueries({ queryKey: eventKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
    onError: (error) => reloadAfterRejection(queryClient, error),
  });
}

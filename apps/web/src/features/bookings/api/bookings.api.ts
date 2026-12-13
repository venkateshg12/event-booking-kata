import {
  IDEMPOTENCY_KEY_HEADER,
  type ApiEnvelope,
  type BookingTab,
  type Page,
  type PageMeta,
  type PublicBooking,
} from '@event-booking/shared';

import { http } from '@/lib/http';

export type BookTicketsInput = {
  eventId: string;
  tickets: number;
  // The same key on a retry returns the first booking instead of a second one.
  idempotencyKey: string;
};

// Books tickets for the logged-in user. 409 when the seats are gone or the event started.
export const bookTickets = async ({ eventId, tickets, idempotencyKey }: BookTicketsInput) =>
  (
    await http.post<ApiEnvelope<PublicBooking>>(
      `/events/${encodeURIComponent(eventId)}/book`,
      { tickets },
      { headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
    )
  ).data.data;

// One page (10) of the logged-in user's bookings in one tab, newest first.
export const listMyBookings = async (
  tab: BookingTab,
  page: number,
): Promise<Page<PublicBooking>> => {
  const { data } = await http.get<ApiEnvelope<PublicBooking[], PageMeta>>('/bookings/me', {
    params: { tab, page },
  });
  return { items: data.data, meta: data.meta! };
};

// Cancels one booking and returns it. 409 when it is already cancelled or the
// event started; 404 when it is not found; 403 when it is not theirs.
export const cancelBooking = async (id: string) =>
  (await http.post<ApiEnvelope<PublicBooking>>(`/bookings/${encodeURIComponent(id)}/cancel`)).data
    .data;

import type {
  ApiEnvelope,
  BookingTab,
  BookTicketsSchema,
  PublicBooking,
} from '@event-booking/shared';

import { http } from '@/lib/http';

// Books tickets for the logged-in user. 409 when the seats are gone or the event started.
export const bookTickets = async (body: BookTicketsSchema) =>
  (await http.post<ApiEnvelope<PublicBooking>>('/bookings', body)).data.data;

// The logged-in user's bookings in one tab, newest first.
export const listMyBookings = async (tab: BookingTab) =>
  (await http.get<ApiEnvelope<PublicBooking[]>>('/bookings', { params: { tab } })).data.data;

// Cancels one booking and returns it. 409 when it is already cancelled or the
// event started; 404 when it is not found; 403 when it is not theirs.
export const cancelBooking = async (id: string) =>
  (await http.post<ApiEnvelope<PublicBooking>>(`/bookings/${encodeURIComponent(id)}/cancel`)).data
    .data;

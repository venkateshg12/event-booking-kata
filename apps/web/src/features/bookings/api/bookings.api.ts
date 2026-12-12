import type { ApiEnvelope, BookTicketsSchema, PublicBooking } from '@event-booking/shared';

import { http } from '@/lib/http';

// Books tickets for the logged-in user. 409 when the seats are gone or the event started.
export const bookTickets = async (body: BookTicketsSchema) =>
  (await http.post<ApiEnvelope<PublicBooking>>('/bookings', body)).data.data;

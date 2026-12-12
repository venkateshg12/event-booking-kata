import type {
  ApiEnvelope,
  CreateEventSchema,
  Page,
  PageMeta,
  PublicEvent,
  UpdateEventSchema,
} from '@event-booking/shared';

import { http } from '@/lib/http';
import { hasFilters, type EventQuery } from '@/utils/events/filtersToQuery';

// The admin table reads the same endpoints as the events page (E9: upcoming
// events only): no filters → the plain list, any filter → search.
export const listAdminEvents = async (query: EventQuery): Promise<Page<PublicEvent>> => {
  const path = hasFilters(query) ? '/events/search' : '/events';
  const { data } = await http.get<ApiEnvelope<PublicEvent[], PageMeta>>(path, { params: query });
  return { items: data.data, meta: data.meta! };
};

// Admin calls. All of them need an admin session; the server checks it too.
export const createEvent = async (body: CreateEventSchema) =>
  (await http.post<ApiEnvelope<PublicEvent>>('/events', body)).data.data;

export const updateEvent = async ({ id, body }: { id: string; body: UpdateEventSchema }) =>
  (await http.put<ApiEnvelope<PublicEvent>>(`/events/${encodeURIComponent(id)}`, body)).data.data;

export const addSeats = async ({ id, seats }: { id: string; seats: number }) =>
  (
    await http.post<ApiEnvelope<PublicEvent>>(`/events/${encodeURIComponent(id)}/add-seats`, {
      seats,
    })
  ).data.data;

export const deleteEvent = async (id: string) => {
  await http.delete<ApiEnvelope<null>>(`/events/${encodeURIComponent(id)}`);
};

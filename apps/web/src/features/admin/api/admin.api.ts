import type {
  AdminEvent,
  AdminStats,
  ApiEnvelope,
  CreateEventSchema,
  Page,
  PageMeta,
  PublicEvent,
  UpdateEventSchema,
} from '@event-booking/shared';

import { http } from '@/lib/http';
import type { EventQuery } from '@/utils/events/filtersToQuery';

// Admin calls. All of them need an admin session; the server checks it too.

// `when` is left out for the upcoming events, the API's default.
export type AdminView = { when?: 'past' };

// Events with their sales (E15, E18): the same filters, sort and pages as search.
export const listAdminEvents = async (query: EventQuery & AdminView): Promise<Page<AdminEvent>> => {
  const { data } = await http.get<ApiEnvelope<AdminEvent[], PageMeta>>('/admin/events', {
    params: query,
  });
  return { items: data.data, meta: data.meta! };
};

export const getAdminStats = async (view: AdminView) =>
  (await http.get<ApiEnvelope<AdminStats>>('/admin/stats', { params: view })).data.data;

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

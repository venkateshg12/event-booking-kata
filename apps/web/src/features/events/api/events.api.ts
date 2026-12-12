import type { ApiEnvelope, Page, PageMeta, PublicEvent } from '@event-booking/shared';

import { http } from '@/lib/http';

import { hasFilters, type EventQuery } from '@/utils/events/filtersToQuery';

// No filters → the plain list; any filter → search (DESIGN §5.6).
export const listEvents = async (query: EventQuery): Promise<Page<PublicEvent>> => {
  const path = hasFilters(query) ? '/events/search' : '/events';
  const { data } = await http.get<ApiEnvelope<PublicEvent[], PageMeta>>(path, { params: query });
  return { items: data.data, meta: data.meta! };
};

// One event, upcoming or started (E12). 404 when it is deleted or unknown.
export const getEvent = async (id: string) =>
  (await http.get<ApiEnvelope<PublicEvent>>(`/events/${encodeURIComponent(id)}`)).data.data;

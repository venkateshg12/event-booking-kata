import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { eventKeys } from '@/lib/queryKeys';

import type { EventQuery } from '@/utils/events/filtersToQuery';
import { getEvent, listEvents } from './events.api';

// Key + fetching function together, so a hook and a prefetch use the same
// ones. The keys themselves live in lib/queryKeys, shared by every feature.
export const eventQueries = {
  list: (query: EventQuery) =>
    queryOptions({
      queryKey: eventKeys.list(query),
      queryFn: () => listEvents(query),
      placeholderData: keepPreviousData, // the old page stays while the next loads
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: eventKeys.detail(id),
      queryFn: () => getEvent(id),
    }),
};

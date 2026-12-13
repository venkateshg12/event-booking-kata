import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { adminKeys } from '@/lib/queryKeys';
import type { EventQuery } from '@/utils/events/filtersToQuery';

import { getAdminStats, listAdminEvents } from './admin.api';

// The admin's numbers are never counted as fresh: other people book and cancel
// all the time, so every visit asks again (E15).
export const adminQueries = {
  events: (query: EventQuery) =>
    queryOptions({
      queryKey: adminKeys.events(query),
      queryFn: () => listAdminEvents(query),
      placeholderData: keepPreviousData, // the old page stays while the next loads
      staleTime: 0,
    }),
  stats: () => queryOptions({ queryKey: adminKeys.stats(), queryFn: getAdminStats, staleTime: 0 }),
};

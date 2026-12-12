import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { adminKeys } from '@/lib/queryKeys';
import type { EventQuery } from '@/utils/events/filtersToQuery';

import { listAdminEvents } from './admin.api';

export const adminQueries = {
  events: (query: EventQuery) =>
    queryOptions({
      queryKey: adminKeys.events(query),
      queryFn: () => listAdminEvents(query),
      placeholderData: keepPreviousData, // the old page stays while the next loads
    }),
};

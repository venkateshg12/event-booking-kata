import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { EventQuery } from '../utils/filtersToQuery';
import { listEvents } from './events.api';

// One place for query keys, so a hook, a prefetch and an invalidation agree.
export const eventKeys = {
  all: ['events'] as const,
  lists: () => [...eventKeys.all, 'list'] as const,
  list: (query: EventQuery) =>
    queryOptions({
      queryKey: [...eventKeys.lists(), query] as const,
      queryFn: () => listEvents(query),
      placeholderData: keepPreviousData, // the old page stays while the next loads
    }),
};

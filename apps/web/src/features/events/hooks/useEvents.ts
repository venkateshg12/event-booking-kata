import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { eventKeys } from '../api/events.keys';
import type { EventQuery } from '../utils/filtersToQuery';

// One page of events. When it arrives, the next page is fetched ahead of
// time, so "Next" feels instant (03 §7).
export function useEvents(query: EventQuery) {
  const queryClient = useQueryClient();
  const result = useQuery(eventKeys.list(query));
  const { data, isPlaceholderData } = result;

  useEffect(() => {
    if (!data || isPlaceholderData) return; // the old page is not this query's answer
    if (query.page < data.meta.totalPages) {
      void queryClient.prefetchQuery(eventKeys.list({ ...query, page: query.page + 1 }));
    }
  }, [data, isPlaceholderData, query, queryClient]);

  return result;
}

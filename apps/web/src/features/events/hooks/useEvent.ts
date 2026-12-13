import type { Page, PublicEvent } from '@event-booking/shared';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { eventKeys } from '@/lib/queryKeys';

import { eventQueries } from '../api/events.queries';

// The event as a list already has it, if any list in the cache does.
function findInLists(queryClient: QueryClient, id: string) {
  const lists = queryClient.getQueriesData<Page<PublicEvent>>({ queryKey: eventKeys.lists() });
  for (const [, page] of lists) {
    const found = Array.isArray(page?.items) ? page.items.find((event) => event.id === id) : null;
    if (found) return found;
  }
  return undefined;
}

// One event. If a list has it already, the page draws at once with that
// copy, marked old (updatedAt 0), so the real one still loads (data-layer §3).
export function useEvent(id: string, { enabled = true }: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();

  return useQuery({
    ...eventQueries.detail(id),
    enabled,
    initialData: () => findInLists(queryClient, id),
    initialDataUpdatedAt: 0,
  });
}

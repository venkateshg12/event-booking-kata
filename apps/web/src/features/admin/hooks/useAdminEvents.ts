import { useQuery } from '@tanstack/react-query';

import type { EventQuery } from '@/utils/events/filtersToQuery';

import { adminQueries } from '../api/admin.queries';

// One page of the admin table.
export const useAdminEvents = (query: EventQuery) => useQuery(adminQueries.events(query));

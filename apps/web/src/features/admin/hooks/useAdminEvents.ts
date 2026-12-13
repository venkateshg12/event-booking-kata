import { useQuery } from '@tanstack/react-query';

import type { EventQuery } from '@/utils/events/filtersToQuery';

import type { AdminView } from '../api/admin.api';
import { adminQueries } from '../api/admin.queries';

// One page of the admin table.
export const useAdminEvents = (query: EventQuery & AdminView) =>
  useQuery(adminQueries.events(query));

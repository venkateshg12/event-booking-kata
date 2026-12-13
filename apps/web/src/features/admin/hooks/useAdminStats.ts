import { useQuery } from '@tanstack/react-query';

import { adminQueries } from '../api/admin.queries';

// The totals over the upcoming events.
export const useAdminStats = () => useQuery(adminQueries.stats());

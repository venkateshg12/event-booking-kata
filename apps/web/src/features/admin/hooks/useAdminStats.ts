import { useQuery } from '@tanstack/react-query';

import type { AdminView } from '../api/admin.api';
import { adminQueries } from '../api/admin.queries';

// The totals over the upcoming events, or over the past ones.
export const useAdminStats = (view: AdminView) => useQuery(adminQueries.stats(view));

import { CalendarX } from 'lucide-react';
import { useEffect } from 'react';

import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { QueryState } from '@/components/common/QueryState';
import { useEventFilters } from '@/hooks/useEventFilters';

import { StatsSkeleton } from '../components/StatsSkeleton';
import { StatsTable } from '../components/StatsTable';
import { StatTiles } from '../components/StatTiles';
import { useAdminEvents } from '../hooks/useAdminEvents';
import { useAdminStats } from '../hooks/useAdminStats';

// X6. Loaded lazily by the router, like Manage events. Only the page is in the
// URL: the totals are over every upcoming event, so the table takes no filters.
export function Component() {
  const { filters, setPage, pageSearch } = useEventFilters();
  const stats = useAdminStats();
  const events = useAdminEvents({ page: filters.page });

  // A page past the end (events started meanwhile, or an old link) shows the last page instead.
  const lastPage = events.data && !events.isPlaceholderData ? events.data.meta.totalPages : 0;
  const pastEnd = lastPage > 0 && filters.page > lastPage;
  useEffect(() => {
    if (pastEnd) setPage(lastPage, { replace: true });
  }, [pastEnd, lastPage, setPage]);

  // One page to wait for and one to fail, from the two requests.
  const both = {
    data: stats.data && events.data && { stats: stats.data, events: events.data },
    isPending: stats.isPending || events.isPending,
    isError: stats.isError || events.isError,
    error: stats.error ?? events.error,
    refetch: () => Promise.all([stats.refetch(), events.refetch()]),
  };

  return (
    <div className="grid gap-6">
      <PageHeader title="Stats" description="Sales of the upcoming events." />
      <QueryState
        query={both}
        isEmpty={() => false} // the totals show even with no events
        loading={<StatsSkeleton />}
        errorTitle="Couldn't load stats"
        empty={null}
      >
        {(loaded) => (
          <>
            <StatTiles stats={loaded.stats} />
            {loaded.events.items.length === 0 && !pastEnd ? (
              <EmptyState icon={CalendarX} title="No upcoming events" />
            ) : (
              <StatsTable events={loaded.events.items} />
            )}
            <Pagination
              page={filters.page}
              totalPages={loaded.events.meta.totalPages}
              searchFor={pageSearch}
            />
          </>
        )}
      </QueryState>
    </div>
  );
}

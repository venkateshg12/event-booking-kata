import { CalendarX, SearchX } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { QueryState } from '@/components/common/QueryState';
import { SkeletonGrid } from '@/components/common/SkeletonGrid';
import { EventFilters } from '@/components/filters/EventFilters';
import { Button } from '@/components/ui/button';
import { useClockAtStarts } from '@/hooks/useClockAtStarts';
import { useEventFilters } from '@/hooks/useEventFilters';
import { cn } from '@/lib/utils';

import { EventGrid } from '../components/EventGrid';
import { useEvents } from '../hooks/useEvents';

// DESIGN §5.6: upcoming events, with filters and pages that live in the URL.
export function EventsPage() {
  const api = useEventFilters();
  const { query, hasFilters, setPage, clear, pageSearch } = api;
  const events = useEvents(query);
  const { data, isPlaceholderData } = events;

  // For the Started / Sold out choice; moves on when a listed event starts.
  const now = useClockAtStarts(data?.items.map((event) => event.startsAt) ?? []);

  // A page past the end (events started meanwhile, or an old link) shows
  // the last page instead.
  const lastPage = data && !isPlaceholderData ? data.meta.totalPages : 0;
  const pastEnd = lastPage > 0 && query.page > lastPage;
  useEffect(() => {
    if (pastEnd) setPage(lastPage, { replace: true });
  }, [pastEnd, lastPage, setPage]);

  // After using Prev / Next, move to the results and say where we are.
  // Not after a filter change: focus must stay in the box being typed in.
  const results = useRef<HTMLHeadingElement>(null);
  const focusAfterPaging = useRef(false);
  useEffect(() => {
    if (!focusAfterPaging.current) return;
    focusAfterPaging.current = false;
    results.current?.focus();
    results.current?.scrollIntoView({ block: 'start' });
  }, [query.page]);

  const clearButton = (
    <Button variant="outline" onClick={clear}>
      Clear filters
    </Button>
  );

  return (
    <div className="grid gap-8">
      <PageHeader title="Upcoming events" description="Find something to do." />
      <EventFilters api={api} />

      <section className="grid gap-4" aria-label="Results">
        {data && data.meta.total > 0 && (
          <h2
            ref={results}
            tabIndex={-1}
            aria-live="polite"
            className="text-sm text-muted-foreground outline-none"
          >
            {data.meta.total} {data.meta.total === 1 ? 'event' : 'events'}
          </h2>
        )}

        <QueryState
          query={events}
          isEmpty={(page) => page.items.length === 0 && !pastEnd}
          loading={<SkeletonGrid label="Loading events" />}
          errorTitle="Couldn't load events"
          empty={
            hasFilters ? (
              <EmptyState
                icon={SearchX}
                title="No events match your filters"
                text="Change the filters, or clear them."
                action={clearButton}
              />
            ) : (
              <EmptyState
                icon={CalendarX}
                title="No upcoming events yet."
                text="Check back soon."
              />
            )
          }
        >
          {(page) => (
            <>
              <div
                aria-busy={isPlaceholderData}
                className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}
              >
                <EventGrid events={page.items} now={now} />
              </div>
              <Pagination
                page={query.page}
                totalPages={page.meta.totalPages}
                searchFor={pageSearch}
                onNavigate={() => {
                  focusAfterPaging.current = true;
                }}
              />
            </>
          )}
        </QueryState>
      </section>
    </div>
  );
}

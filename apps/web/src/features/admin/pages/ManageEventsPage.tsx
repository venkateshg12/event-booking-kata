import { CalendarX, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { AlertPopup } from '@/components/common/AlertPopup';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { QueryState } from '@/components/common/QueryState';
import { EventFilters } from '@/components/filters/EventFilters';
import { Button } from '@/components/ui/button';
import { useEventFilters } from '@/hooks/useEventFilters';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import type { PublicEvent } from '@event-booking/shared';

import { AdminTableSkeleton } from '../components/AdminTableSkeleton';
import { AdminTabs } from '../components/AdminTabs';
import { AddSeatsDialog } from '../components/AddSeatsDialog';
import { EventFormDialog } from '../components/EventFormDialog';
import { EventRowCards } from '../components/EventRowCards';
import { EventTable } from '../components/EventTable';
import { useAdminEvents } from '../hooks/useAdminEvents';
import { useAdminTab } from '../hooks/useAdminTab';
import { useDeleteEvent } from '../hooks/useEventMutations';

// DESIGN §5.9. Loaded lazily by the router, so guests never download admin code.
// The filters and the page live in the URL, exactly like the events page.
export function Component() {
  const api = useEventFilters();
  const { query, hasFilters, setPage, pageSearch } = api;
  const { tab, setTab, view, past } = useAdminTab();
  const events = useAdminEvents({ ...query, ...view });
  const { data, isPlaceholderData } = events;
  const { show, popup } = usePopup();
  // 'new' is the create form; an event is the edit form for it.
  const [form, setForm] = useState<'new' | PublicEvent | null>(null);
  const [addingTo, setAddingTo] = useState<PublicEvent | null>(null);
  const remove = useDeleteEvent();

  const deleteEvent = (event: PublicEvent) =>
    remove.mutate(event.id, {
      onSuccess: () => toast.success('Event deleted'),
      onError: (error) =>
        show({ type: 'error', title: 'Could not delete', message: toApiError(error).message }),
    });

  // Closing the warning does nothing: only "Yes, delete it" sends the delete.
  const askToDelete = (event: PublicEvent) =>
    show({
      type: 'warning',
      title: `Delete ${event.name}?`,
      message: 'Its confirmed bookings will be cancelled. This cannot be undone.',
      note: 'Everyone with a booking will be emailed.',
      actionLabel: 'Yes, delete it',
      onAction: () => deleteEvent(event),
    });

  const actions = { onEdit: setForm, onAddSeats: setAddingTo, onDelete: askToDelete };

  // A page past the end (events started meanwhile, or an old link) shows the last page instead.
  const lastPage = data && !isPlaceholderData ? data.meta.totalPages : 0;
  const pastEnd = lastPage > 0 && query.page > lastPage;
  useEffect(() => {
    if (pastEnd) setPage(lastPage, { replace: true });
  }, [pastEnd, lastPage, setPage]);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Manage events"
        action={<Button onClick={() => setForm('new')}>New event</Button>}
      />
      <AdminTabs value={tab} onChange={setTab} />
      <EventFilters api={api} past={past} />

      <section aria-label="Events list" className="grid gap-4">
        <QueryState
          query={events}
          isEmpty={(page) => page.items.length === 0 && !pastEnd}
          loading={<AdminTableSkeleton />}
          errorTitle="Couldn't load events"
          empty={
            hasFilters ? (
              <EmptyState
                icon={SearchX}
                title="No events match your filters"
                text="Change the filters above, or clear them."
              />
            ) : past ? (
              <EmptyState icon={CalendarX} title="No past events" />
            ) : (
              <EmptyState
                icon={CalendarX}
                title="No events yet"
                text="Create the first one with New event."
              />
            )
          }
        >
          {(page) => (
            <>
              <div
                aria-busy={isPlaceholderData}
                className={cn('grid gap-4 transition-opacity', isPlaceholderData && 'opacity-60')}
              >
                <EventTable events={page.items} actions={actions} />
                <EventRowCards events={page.items} actions={actions} />
              </div>
              <Pagination
                page={query.page}
                totalPages={page.meta.totalPages}
                searchFor={pageSearch}
              />
            </>
          )}
        </QueryState>
      </section>

      {form && (
        <EventFormDialog
          event={form === 'new' ? undefined : form}
          onClose={() => setForm(null)}
          onProblem={(message, close) => {
            if (close) setForm(null);
            show({ type: 'error', title: 'Could not save', message });
          }}
        />
      )}
      {addingTo && (
        <AddSeatsDialog
          event={addingTo}
          onClose={() => setAddingTo(null)}
          onRejected={(message) => {
            setAddingTo(null);
            show({ type: 'error', title: 'Could not save', message });
          }}
        />
      )}
      <AlertPopup {...popup} />
    </div>
  );
}

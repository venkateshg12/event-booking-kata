import { MapPin } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { paths } from '@/app/router/paths';
import { ErrorState } from '@/components/common/ErrorState';
import { PageTitle } from '@/components/common/PageTitle';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toApiError } from '@/lib/apiError';
import { formatFullDate } from '@/utils/format/date';

import { BackLink } from '../components/BackLink';
import { BookingPanel } from '../components/BookingPanel';
import { DateTile } from '../components/DateTile';
import { EventActions } from '../components/EventActions';
import { EventDescription } from '../components/EventDescription';
import { useEvent } from '../hooks/useEvent';
import { categoryLabel } from '@/utils/events/categories';

const TITLE_SUFFIX = 'Event Booking';

function EventSkeleton() {
  return (
    <div role="status" aria-label="Loading event" className="grid gap-6">
      <Skeleton className="h-4 w-24" />
      <div className="flex items-center gap-4">
        <Skeleton className="size-20 rounded-2xl" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-2/3" />
        </div>
      </div>
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-4 w-1/3" />
    </div>
  );
}

// DESIGN §5.6/pages-and-components §6: one event, open to everyone (E12).
export function EventDetailPage() {
  const { id = '' } = useParams();
  const query = useEvent(id);
  const { data: event } = query;

  // A deleted or wrong link is final: no "Try again".
  if (query.isError && toApiError(query.error).status === 404) {
    return (
      <div className="grid gap-4">
        <title>{`Event not found · ${TITLE_SUFFIX}`}</title>
        <PageTitle>Event not found</PageTitle>
        <p className="text-muted-foreground">
          This event may have been removed, or the link is wrong.
        </p>
        <Button asChild className="w-fit">
          <Link to={paths.events}>Browse events</Link>
        </Button>
      </div>
    );
  }

  if (!event) {
    return query.isError ? (
      <ErrorState
        title="Couldn't load this event"
        message={toApiError(query.error).message}
        onRetry={() => void query.refetch()}
      />
    ) : (
      <EventSkeleton />
    );
  }

  return (
    <div className="grid gap-8 pb-24 lg:grid-cols-3 lg:pb-0">
      <title>{`${event.name} · ${TITLE_SUFFIX}`}</title>
      <div className="grid content-start gap-6 lg:col-span-2">
        <BackLink />
        <div className="flex items-center gap-4">
          <DateTile startsAt={event.startsAt} category={event.category} large />
          <div className="grid gap-1">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {categoryLabel(event.category)}
            </span>
            <PageTitle>{event.name}</PageTitle>
          </div>
        </div>
        <ul className="grid gap-2 text-zinc-700 dark:text-zinc-300">
          <li>{formatFullDate(event.startsAt)}</li>
          <li className="flex items-center gap-1.5">
            <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>{event.venue}</span>
          </li>
        </ul>
        <EventActions event={event} />
        {event.description && <EventDescription text={event.description} />}
      </div>
      <aside aria-label="Booking">
        <BookingPanel event={event} />
      </aside>
    </div>
  );
}

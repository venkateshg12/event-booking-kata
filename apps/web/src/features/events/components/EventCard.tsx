import type { PublicEvent } from '@event-booking/shared';
import { MapPin } from 'lucide-react';
import { Link } from 'react-router';

import { paths } from '@/app/router/paths';
import { formatCardDate } from '@/utils/format/date';
import { formatPrice } from '@/utils/format/price';

import { closedReason, seatState } from '../utils/seatState';
import { BookAction } from './BookAction';
import { DateTile } from './DateTile';
import { SeatsBadge } from './SeatsBadge';

// One event in the grid (pages-and-components §5). The whole card opens the event page, and
// the name link is the only thing screen readers announce for that.
export function EventCard({ event, now }: { event: PublicEvent; now: Date }) {
  const state = seatState(event, now);
  const nameId = `event-${event.id}-name`;

  return (
    <article
      aria-labelledby={nameId}
      className="relative grid gap-3 rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center gap-3">
        <DateTile startsAt={event.startsAt} category={event.category} />
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {event.category}
        </span>
      </div>

      <p className="text-xs font-semibold tracking-wide text-indigo-600 dark:text-indigo-400 uppercase">
        {formatCardDate(event.startsAt)}
      </p>

      <h3 className="line-clamp-2 text-lg font-semibold text-foreground">
        <Link
          id={nameId}
          to={paths.event(event.id)}
          state={{ fromList: true }} // so the event page can go Back to this list
          className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-indigo-600/50"
        >
          {event.name}
        </Link>
      </h3>

      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <MapPin className="size-4 shrink-0" aria-hidden />
        <span>{event.venue}</span>
      </p>

      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="font-semibold text-foreground tabular-nums">
          {formatPrice(event.price)}
        </span>
        <div className="flex items-center gap-3">
          <SeatsBadge state={state} seats={event.seatsAvailable} />
          <BookAction event={event} closedReason={closedReason(state)} />
        </div>
      </div>
    </article>
  );
}

import type { PublicEvent } from '@event-booking/shared';
import { MapPin } from 'lucide-react';
import { Link } from 'react-router';

import { paths } from '@/app/router/paths';
import { cn } from '@/lib/utils';
import { formatCardDate, formatDateTile } from '@/utils/format/date';
import { formatPrice } from '@/utils/format/price';

import { categoryColours } from '../utils/categories';
import { seatState } from '../utils/seatState';
import { BookButton } from './BookButton';
import { SeatsBadge } from './SeatsBadge';

// One event in the grid (04 §5). The whole card opens the event page, and
// the name link is the only thing screen readers announce for that.
export function EventCard({ event, now }: { event: PublicEvent; now: Date }) {
  const state = seatState(event, now);
  const tile = formatDateTile(event.startsAt);
  const nameId = `event-${event.id}-name`;

  return (
    <article
      aria-labelledby={nameId}
      className="relative grid gap-3 rounded-2xl border bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center gap-3">
        <div
          className={cn(
            'flex size-14 flex-col items-center justify-center rounded-xl',
            categoryColours[event.category],
          )}
          aria-hidden
        >
          <span className="text-xs font-semibold leading-none">{tile.month}</span>
          <span className="text-xl font-semibold leading-tight">{tile.day}</span>
        </div>
        <span className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
          {event.category}
        </span>
      </div>

      <p className="text-xs font-semibold tracking-wide text-indigo-600 uppercase">
        {formatCardDate(event.startsAt)}
      </p>

      <h3 className="line-clamp-2 text-lg font-semibold text-zinc-900">
        <Link
          id={nameId}
          to={paths.event(event.id)}
          className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-indigo-600/50"
        >
          {event.name}
        </Link>
      </h3>

      <p className="flex items-center gap-1.5 text-sm text-zinc-500">
        <MapPin className="size-4 shrink-0" aria-hidden />
        <span>{event.venue}</span>
      </p>

      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="font-semibold text-zinc-900 tabular-nums">{formatPrice(event.price)}</span>
        <div className="flex items-center gap-3">
          <SeatsBadge state={state} seats={event.seatsAvailable} />
          {(state === 'available' || state === 'few') && (
            <BookButton eventId={event.id} eventName={event.name} />
          )}
        </div>
      </div>
    </article>
  );
}

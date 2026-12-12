import type { PublicBooking } from '@event-booking/shared';
import { Loader2, MapPin } from 'lucide-react';
import { Link } from 'react-router';

import { paths } from '@/app/router/paths';
import { Button } from '@/components/ui/button';
import { formatDateTile, formatFullDate, formatShortDate } from '@/utils/format/date';
import { formatPrice } from '@/utils/format/price';

import { bookingStatus, canCancel } from '../utils/bookingStatus';
import { BookingStatusBadge } from './BookingStatusBadge';

type Props = {
  booking: PublicBooking;
  now: Date;
  cancelling: boolean; // this booking's cancel is on its way
  onCancel: (booking: PublicBooking) => void;
};

// One booking: the event, what was paid, its status, and Cancel while it can be.
export function BookingCard({ booking, now, cancelling, onCancel }: Props) {
  const { event } = booking;
  const status = bookingStatus(booking, now);
  const { month, day } = formatDateTile(event.startsAt);
  const tickets = `${booking.tickets} ticket${booking.tickets === 1 ? '' : 's'}`;

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-2xl border bg-white p-5 shadow-sm">
      <div
        aria-hidden
        className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-zinc-100 text-zinc-700"
      >
        <span className="text-xs leading-none font-semibold">{month}</span>
        <span className="text-xl leading-tight font-semibold">{day}</span>
      </div>

      <div className="grid min-w-0 flex-1 gap-1">
        <h3 className="text-lg font-semibold text-zinc-900">
          <Link to={paths.event(event.id)} className="hover:underline">
            {event.name}
          </Link>
        </h3>
        <p className="text-sm text-zinc-700">{formatFullDate(event.startsAt)}</p>
        <p className="flex items-center gap-1.5 text-sm text-zinc-500">
          <MapPin className="size-4 shrink-0" aria-hidden />
          <span>{event.venue}</span>
        </p>
        <p className="text-sm text-zinc-500">
          {`${tickets} · ${formatPrice(booking.totalPrice)} · booked ${formatShortDate(booking.bookedAt)}`}
        </p>
      </div>

      <div className="flex items-center gap-3">
        <BookingStatusBadge status={status} cancelledAt={booking.cancelledAt} />
        {canCancel(booking, now) && (
          <Button
            variant="outline"
            disabled={cancelling}
            aria-label={`Cancel booking for ${event.name}`}
            onClick={() => onCancel(booking)}
          >
            {cancelling && <Loader2 className="animate-spin" aria-hidden />}
            {cancelling ? 'Cancelling…' : 'Cancel'}
          </Button>
        )}
      </div>
    </li>
  );
}

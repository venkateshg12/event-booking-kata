import type { PublicEvent } from '@event-booking/shared';

import { useClockAtStarts } from '@/hooks/useClockAtStarts';
import { formatPrice } from '@/utils/format/price';

import { closedReason, seatState } from '../utils/seatState';
import { BookAction } from './BookAction';
import { SeatsBadge } from './SeatsBadge';

// Price, seats and Book. On a desktop it is a card beside the details; on a
// phone it is a bar fixed to the bottom of the screen.
export function BookingPanel({ event }: { event: PublicEvent }) {
  // Started / Sold out follow the event, and the clock when it starts.
  const now = useClockAtStarts([event.startsAt]);
  const state = seatState(event, now);

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card p-4 lg:sticky lg:top-20 lg:rounded-2xl lg:border lg:p-5 lg:shadow-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 lg:grid lg:gap-4">
        <div className="grid gap-1">
          <span className="text-xl font-semibold text-foreground tabular-nums">
            {formatPrice(event.price)}
          </span>
          <SeatsBadge state={state} seats={event.seatsAvailable} />
        </div>
        <div className="lg:[&>button]:w-full">
          <BookAction event={event} closedReason={closedReason(state)} openFromUrl />
        </div>
      </div>
    </div>
  );
}

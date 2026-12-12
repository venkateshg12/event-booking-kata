import type { PublicEvent } from '@event-booking/shared';
import { useMemo } from 'react';

import { formatPrice } from '@/utils/format/price';

import { seatState } from '../utils/seatState';
import { BookAction } from './BookAction';
import { SeatsBadge } from './SeatsBadge';

// Price, seats and Book. On a desktop it is a card beside the details; on a
// phone it is a bar fixed to the bottom of the screen.
export function BookingPanel({ event }: { event: PublicEvent }) {
  // Started / Sold out are worked out again whenever the event changes.
  const state = useMemo(() => seatState(event, new Date()), [event]);

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white p-4 lg:sticky lg:top-20 lg:rounded-2xl lg:border lg:p-5 lg:shadow-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 lg:grid lg:gap-4">
        <div className="grid gap-1">
          <span className="text-xl font-semibold text-zinc-900 tabular-nums">
            {formatPrice(event.price)}
          </span>
          <SeatsBadge state={state} seats={event.seatsAvailable} />
        </div>
        {state === 'started' && <p className="text-sm text-zinc-500">This event has started</p>}
        <div className="lg:[&>button]:w-full">
          <BookAction
            event={event}
            canBook={state === 'available' || state === 'few'}
            openFromUrl
          />
        </div>
      </div>
    </div>
  );
}

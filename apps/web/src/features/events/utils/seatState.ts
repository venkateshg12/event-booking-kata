import type { PublicEvent } from '@event-booking/shared';

import { FEW_SEATS } from '@/utils/format/seats';

export type SeatState = 'started' | 'soldOut' | 'few' | 'sellingFast' | 'available';

// One answer for what a card, the event page and the booking dialog show
// (pages-and-components §5). The order matters: Started beats Sold out beats Only n left
// beats Selling fast (E16).
export function seatState(event: PublicEvent, now: Date): SeatState {
  if (new Date(event.startsAt) <= now) return 'started';
  if (event.seatsAvailable === 0) return 'soldOut';
  if (event.seatsAvailable <= FEW_SEATS) return 'few';
  if (event.sellingFast) return 'sellingFast';
  return 'available';
}

export type ClosedReason = Extract<SeatState, 'started' | 'soldOut'>;

// Why it can't be booked, or undefined when it can.
export const closedReason = (state: SeatState): ClosedReason | undefined =>
  state === 'started' || state === 'soldOut' ? state : undefined;

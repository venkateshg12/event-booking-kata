import type { PublicEvent } from '@event-booking/shared';

import { FEW_SEATS } from '@/utils/format/seats';

export type SeatState = 'started' | 'soldOut' | 'few' | 'available';

// One answer for what a card, the event page and the booking dialog show
// (04 §5). The order matters: Started beats Sold out beats Only n left.
export function seatState(event: PublicEvent, now: Date): SeatState {
  if (new Date(event.startsAt) <= now) return 'started';
  if (event.seatsAvailable === 0) return 'soldOut';
  if (event.seatsAvailable <= FEW_SEATS) return 'few';
  return 'available';
}

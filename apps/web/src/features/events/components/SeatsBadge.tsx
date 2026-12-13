import { cn } from '@/lib/utils';
import { formatSeats } from '@/utils/format/seats';

import type { SeatState } from '../utils/seatState';

// The seats left. Nothing when the event is sold out or has started: the
// turned-off Book button says so, and the reason is not shown twice.
export function SeatsBadge({ state, seats }: { state: SeatState; seats: number }) {
  if (state === 'soldOut' || state === 'started') return null;

  return (
    <span
      className={cn(
        'text-sm tabular-nums',
        state === 'available' && 'text-muted-foreground',
        state === 'few' && 'font-medium text-amber-700 dark:text-amber-400',
      )}
    >
      {formatSeats(seats)}
    </span>
  );
}

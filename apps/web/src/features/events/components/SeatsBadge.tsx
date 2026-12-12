import { cn } from '@/lib/utils';
import { formatSeats } from '@/utils/format/seats';

import type { SeatState } from '../utils/seatState';

// One badge at a time (04 §5): too many badges stop meaning anything.
export function SeatsBadge({ state, seats }: { state: SeatState; seats: number }) {
  const text = state === 'started' ? 'Started' : formatSeats(seats);

  return (
    <span
      className={cn(
        'text-sm tabular-nums',
        state === 'available' && 'text-zinc-500',
        state === 'few' && 'font-medium text-amber-600',
        (state === 'soldOut' || state === 'started') &&
          'rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-500',
      )}
    >
      {text}
    </span>
  );
}

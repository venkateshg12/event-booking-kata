import type { PublicBooking } from '@event-booking/shared';

import { cn } from '@/lib/utils';
import { formatShortDate } from '@/utils/format/date';

import type { BookingStatus } from '../utils/bookingStatus';

type Props = { status: BookingStatus; cancelledAt: PublicBooking['cancelledAt'] };

const styles: Record<BookingStatus, string> = {
  confirmed: 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
  cancelled: 'bg-muted text-zinc-600 dark:text-zinc-300',
  ended: 'bg-muted text-zinc-600 dark:text-zinc-300',
};

// Confirmed, "Cancelled on 12 Dec", or Ended.
export function BookingStatusBadge({ status, cancelledAt }: Props) {
  const label = {
    confirmed: 'Confirmed',
    cancelled: cancelledAt ? `Cancelled on ${formatShortDate(cancelledAt)}` : 'Cancelled',
    ended: 'Ended',
  }[status];

  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        styles[status],
      )}
    >
      {label}
    </span>
  );
}

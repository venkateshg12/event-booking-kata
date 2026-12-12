import type { EventCategory } from '@event-booking/shared';

import { cn } from '@/lib/utils';
import { formatDateTile } from '@/utils/format/date';

import { categoryColours } from '@/utils/events/categories';

// Month over day, in the category's colour. Decoration only: the date is
// always written out beside it.
export function DateTile({
  startsAt,
  category,
  large = false,
}: {
  startsAt: string;
  category: EventCategory;
  large?: boolean;
}) {
  const { month, day } = formatDateTile(startsAt);

  return (
    <div
      aria-hidden
      className={cn(
        'flex flex-col items-center justify-center',
        large ? 'size-20 rounded-2xl' : 'size-14 rounded-xl',
        categoryColours[category],
      )}
    >
      <span className={cn('leading-none font-semibold', large ? 'text-sm' : 'text-xs')}>
        {month}
      </span>
      <span className={cn('leading-tight font-semibold', large ? 'text-3xl' : 'text-xl')}>
        {day}
      </span>
    </div>
  );
}

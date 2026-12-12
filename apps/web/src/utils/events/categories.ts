import type { EventCategory } from '@event-booking/shared';

export const categoryLabel = (category: EventCategory) =>
  category.charAt(0).toUpperCase() + category.slice(1);

// DESIGN §2: light background, dark text. The colour is never the only sign:
// the category is also written next to the tile.
export const categoryColours: Record<EventCategory, string> = {
  concert: 'bg-rose-100 text-rose-700',
  conference: 'bg-sky-100 text-sky-700',
  sports: 'bg-emerald-100 text-emerald-700',
  theatre: 'bg-amber-100 text-amber-800',
};

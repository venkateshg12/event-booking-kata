import type { EventCategory } from '@event-booking/shared';

export const categoryLabel = (category: EventCategory) =>
  category.charAt(0).toUpperCase() + category.slice(1);

// DESIGN §2: light background, dark text. The colour is never the only sign:
// the category is also written next to the tile.
export const categoryColours: Record<EventCategory, string> = {
  concert: 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300',
  conference: 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300',
  sports: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
  theatre: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
};

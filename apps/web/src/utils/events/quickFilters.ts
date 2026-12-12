// X2: Free, Today and This weekend. The URL holds the chip (`free=1`,
// `when=today`), not dates, so a shared or saved link stays true on any day.

export const WHEN_OPTIONS = ['today', 'weekend'] as const;
export type When = (typeof WHEN_OPTIONS)[number];

// The typed filters each chip takes the place of. Both at once would
// contradict each other, so only one of the two is ever kept.
export const REPLACED_BY = {
  free: ['minPrice', 'maxPrice'],
  when: ['from', 'to'],
} as const;

// The first and last moment of the chip's days, in the viewer's time zone.
export function whenRange(when: When, now: Date) {
  const weekday = now.getDay(); // 0 is Sunday
  // The weekend is the coming Saturday and Sunday; on Sunday, only today.
  const isSunday = weekday === 0;
  const first = when === 'today' || isSunday ? 0 : 6 - weekday;
  const last = when === 'today' || isSunday ? 0 : first + 1;

  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate(); // days past the month's end roll into the next one
  return {
    from: new Date(year, month, date + first, 0, 0, 0, 0),
    to: new Date(year, month, date + last, 23, 59, 59, 999),
  };
}

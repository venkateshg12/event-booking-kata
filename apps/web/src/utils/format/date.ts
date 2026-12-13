// Dates arrive as ISO text in UTC and are shown in the user's own time zone
// (docs/design.md §3). This is the only place they become text.

const name = (date: Date, part: 'weekday' | 'month', width: 'short' | 'long') =>
  new Intl.DateTimeFormat('en-US', { [part]: width }).format(date);

// "6:30 PM"; on the hour "4 PM", or "4:00 PM" when `keepZero` is set.
const time = (date: Date, keepZero: boolean) => {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const hour12 = hours % 12 || 12;
  const half = hours < 12 ? 'AM' : 'PM';
  return minutes === 0 && !keepZero
    ? `${hour12} ${half}`
    : `${hour12}:${String(minutes).padStart(2, '0')} ${half}`;
};

// "SAT, 6 MAR · 6:30 PM" on event cards.
export const formatCardDate = (iso: string) => {
  const date = new Date(iso);
  const weekday = name(date, 'weekday', 'short').toUpperCase();
  const month = name(date, 'month', 'short').toUpperCase();
  return `${weekday}, ${date.getDate()} ${month} · ${time(date, false)}`;
};

// "MAR" over a large "6".
export const formatDateTile = (iso: string) => {
  const date = new Date(iso);
  return { month: name(date, 'month', 'short').toUpperCase(), day: String(date.getDate()) };
};

// "Saturday, 6 March 2027 at 6:30 PM" in dialogs and booking cards.
export const formatFullDate = (iso: string) => {
  const date = new Date(iso);
  const weekday = name(date, 'weekday', 'long');
  const month = name(date, 'month', 'long');
  return `${weekday}, ${date.getDate()} ${month} ${date.getFullYear()} at ${time(date, true)}`;
};

// "11 Dec", as in "booked 11 Dec".
export const formatShortDate = (iso: string) => {
  const date = new Date(iso);
  return `${date.getDate()} ${name(date, 'month', 'short')}`;
};

// "6 Mar, 6:30 PM" in the admin table.
export const formatShortDateTime = (iso: string) =>
  `${formatShortDate(iso)}, ${time(new Date(iso), false)}`;

// "Dec 2026", as in "Member since Dec 2026".
export const formatMonthYear = (iso: string) => {
  const date = new Date(iso);
  return `${name(date, 'month', 'short')} ${date.getFullYear()}`;
};

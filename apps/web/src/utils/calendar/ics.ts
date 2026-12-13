import { CALENDAR_DURATION_MINUTES } from '@/constants/calendar';

// An event as a calendar entry: Google Calendar's link, or an .ics file
// (RFC 5545) for Apple and Outlook. Both are made in the browser.
export type CalendarEntry = {
  id: string;
  name: string;
  venue: string;
  startsAt: string;
  url: string; // the event's page
};

// "20270306T130000Z": UTC, as both formats want it.
const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

const end = (start: Date) => new Date(start.getTime() + CALENDAR_DURATION_MINUTES * 60_000);

// "PT2H", "PT1H30M".
const duration = () => {
  const hours = Math.floor(CALENDAR_DURATION_MINUTES / 60);
  const minutes = CALENDAR_DURATION_MINUTES % 60;
  return `PT${hours ? `${hours}H` : ''}${minutes ? `${minutes}M` : ''}`;
};

// Typed text can't add a line, a property or a list of its own (§3.3.11).
const text = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/[;,]/g, '\\$&')
    .replace(/\r\n|\r|\n/g, '\\n');

// A line is at most 75 bytes; the rest goes on lines that start with a space
// (§3.1). Cut between characters, never inside one.
const bytes = (value: string) => new TextEncoder().encode(value).length;
function fold(line: string) {
  let folded = '';
  let length = 0;
  for (const character of line) {
    if (length + bytes(character) > 75) {
      folded += '\r\n ';
      length = 1;
    }
    folded += character;
    length += bytes(character);
  }
  return folded;
}

export function icsFile({ id, name, venue, startsAt, url }: CalendarEntry, now: Date) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Event Booking//EN',
    'BEGIN:VEVENT',
    `UID:${id}@event-booking`, // the same event replaces its old entry
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(new Date(startsAt))}`,
    `DURATION:${duration()}`,
    `SUMMARY:${text(name)}`,
    `LOCATION:${text(venue)}`,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}

export function googleCalendarUrl({ name, venue, startsAt, url }: CalendarEntry) {
  const start = new Date(startsAt);
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: name,
    dates: `${utc(start)}/${utc(end(start))}`,
    location: venue,
    details: url,
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}

// "Jazz: Live!" → "jazz-live.ics". Letters of any language are kept.
export const icsFileName = (name: string) => {
  const slug = name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'event'}.ics`;
};

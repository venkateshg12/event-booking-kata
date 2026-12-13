import { z } from 'zod';

export const EVENT_CATEGORIES = ['concert', 'conference', 'sports', 'theatre'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

// The largest whole number the database column can hold.
const MAX_INT = 2_147_483_647;

// The highest price, in paise (₹30,00,000). Seven tickets at this price
// (MAX_TICKETS) still fit the database's whole number, so a booking total
// can never overflow.
export const MAX_PRICE = 300_000_000;

// The most seats an event can have, whether set when it is made or reached by
// adding seats. The database checks it too.
export const MAX_SEATS = 1_000_000;

// E16: an event is "selling fast" once this share of all its seats is booked.
export const SELLING_FAST_SHARE = 0.7;

// The messages are sent to whoever called the API, so they are written for
// people. A message given to the schema covers its checks too (Zod 4).
const SEATS_RULE = 'Seats must be a whole number from 1 to 1,000,000';
const seatsField = z.number(SEATS_RULE).int().min(1).max(MAX_SEATS);

const priceField = z
  .number('Enter the price in paise, as a whole number 0 or more')
  .int()
  .min(0)
  .max(MAX_PRICE, 'Price can be at most ₹30,00,000');

const textField = (label: string) =>
  z.string(`Enter a ${label.toLowerCase()}`).trim().min(1).max(100, `${label} is too long`);

// Stored uppercase, so "rock-1" and "ROCK-1" are the same code.
const CODE_RULE = 'Use 3 to 20 letters, numbers or hyphens';
const codeField = z
  .string(CODE_RULE)
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z0-9-]{3,20}$/, CODE_RULE));

const categoryField = z.enum(EVENT_CATEGORIES, 'Choose concert, conference, sports or theatre');

// JSON has no date type: dates arrive as ISO 8601 text.
const dateField = z.iso
  .datetime({ offset: true, error: 'Use a date and time like 2027-03-06T18:30:00+05:30' })
  .transform((value) => new Date(value));

// E17: optional plain text; empty means none. Left out of an update, the old
// one is kept, so a client that does not know the field never wipes it.
export const MAX_DESCRIPTION = 2000;
const descriptionField = z
  .string('Description must be text')
  .trim()
  .max(MAX_DESCRIPTION, 'Description can be at most 2,000 characters')
  // Postgres text cannot hold this one character.
  .refine((value) => !value.includes('\u0000'), 'Description has a character that cannot be saved')
  .transform((value) => value || null)
  .nullable()
  .optional();

// Everything an update may change. Seats are left out on purpose: they change
// only by booking, cancelling and add-seats. Zod drops any that are sent.
export const updateEventSchema = z.object({
  code: codeField,
  name: textField('Name'),
  venue: textField('Venue'),
  category: categoryField,
  startsAt: dateField,
  price: priceField, // in paise; 0 means free
  description: descriptionField,
});
export type UpdateEventSchema = z.infer<typeof updateEventSchema>;

export const createEventSchema = updateEventSchema.extend({
  seatsAvailable: seatsField,
});
export type CreateEventSchema = z.infer<typeof createEventSchema>;

// The total after adding is checked by the database update (MAX_SEATS).
export const addSeatsSchema = z.object({ seats: seatsField });

// Query strings are all text, so numbers are converted.
const queryNumber = (message: string, min: number) =>
  z.coerce.number(message).int().min(min).max(MAX_INT);
const queryText = z.string('Send text to search for').trim();

// E14: the orders the list and search offer. `date` is soonest first.
export const EVENT_SORTS = ['date', 'price-asc', 'price-desc', 'name'] as const;
export type EventSort = (typeof EVENT_SORTS)[number];

export const searchEventsSchema = z.object({
  name: queryText.optional(),
  venue: queryText.optional(),
  category: categoryField.optional(),
  from: dateField.optional(),
  to: dateField.optional(),
  minPrice: queryNumber('Min price must be a whole number of paise, 0 or more', 0).optional(),
  maxPrice: queryNumber('Max price must be a whole number of paise, 0 or more', 0).optional(),
  page: queryNumber('Page must be a whole number, 1 or more', 1).default(1),
  sort: z.enum(EVENT_SORTS, 'Sort by date, price-asc, price-desc or name').default('date'),
});
export type SearchEventsSchema = z.infer<typeof searchEventsSchema>;

// E18: admins can also list the events that have started. Only the admin
// routes know `when`: the public list stays upcoming only (E9).
export const EVENT_TIMES = ['upcoming', 'past'] as const;
export type EventTime = (typeof EVENT_TIMES)[number];

export const adminStatsSchema = z.object({
  when: z.enum(EVENT_TIMES, 'Choose upcoming or past').default('upcoming'),
});
export const adminEventsSchema = searchEventsSchema.extend(adminStatsSchema.shape);

// What the API sends back about an event.
export type PublicEvent = {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: string; // ISO 8601
  price: number; // in paise
  seatsAvailable: number;
  sellingFast: boolean; // E16. The numbers behind it are for admins only.
  description: string | null; // E17: plain text
};

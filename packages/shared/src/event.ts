import { z } from 'zod';

export const EVENT_CATEGORIES = ['concert', 'conference', 'sports', 'theatre'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

// The largest whole number the database column can hold.
const MAX_INT = 2_147_483_647;

const wholeNumber = z.number().int().max(MAX_INT);
const textField = z.string().trim().min(1).max(100);

// Stored uppercase, so "rock-1" and "ROCK-1" are the same code.
const codeField = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z0-9-]{3,20}$/, 'Use 3 to 20 letters, numbers or hyphens'));

// JSON has no date type: dates arrive as ISO 8601 text.
const dateField = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

// Everything an update may change. Seats are left out on purpose: they change
// only by booking, cancelling and add-seats. Zod drops any that are sent.
export const updateEventSchema = z.object({
  code: codeField,
  name: textField,
  venue: textField,
  category: z.enum(EVENT_CATEGORIES),
  startsAt: dateField,
  price: wholeNumber.min(0), // in paise; 0 means free
});
export type UpdateEventSchema = z.infer<typeof updateEventSchema>;

export const createEventSchema = updateEventSchema.extend({
  seatsAvailable: wholeNumber.min(1),
});
export type CreateEventSchema = z.infer<typeof createEventSchema>;

export const addSeatsSchema = z.object({ seats: wholeNumber.min(1) });

// Query strings are all text, so numbers are converted.
const queryNumber = z.coerce.number().int().max(MAX_INT);

export const searchEventsSchema = z.object({
  name: z.string().trim().optional(),
  venue: z.string().trim().optional(),
  category: z.enum(EVENT_CATEGORIES).optional(),
  from: dateField.optional(),
  to: dateField.optional(),
  minPrice: queryNumber.min(0).optional(),
  maxPrice: queryNumber.min(0).optional(),
  page: queryNumber.min(1).default(1),
});
export type SearchEventsSchema = z.infer<typeof searchEventsSchema>;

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
};

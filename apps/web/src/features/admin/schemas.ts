import {
  addSeatsSchema,
  createEventSchema,
  EVENT_CATEGORIES,
  MAX_PRICE,
  MAX_SEATS,
  updateEventSchema,
  type PublicEvent,
} from '@event-booking/shared';
import { z } from 'zod';

// The API's own text for a used code (E2): it decides where the error shows.
export const CODE_TAKEN = 'Event code is already used';

// What the admin types is text: rupees, a local date-time, a number of seats.
// These schemas turn it into what the API takes (paise, an ISO time, a
// number) and then pipe it into the shared schema, so the shared rules still
// have the last word. The messages are written for people.
const text = (empty: string, tooLong: string) => z.string().trim().min(1, empty).max(100, tooLong);

// The limits are checked on the typed text too, so a number too big for
// JavaScript still gets the plain message, not a number-format one.
const SEATS_LIMIT = 'Seats must be a whole number from 1 to 1,000,000';
const atMostSeats = (value: string) => Number(value) <= MAX_SEATS;

// Whole rupees, or rupees and up to two decimals: 500, 499.5, 499.50.
const rupees = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, 'Enter a price in rupees, like 500 or 499.50')
  .refine((value) => Number(value) * 100 <= MAX_PRICE, 'Price can be at most ₹30,00,000')
  .transform((value) => Math.round(Number(value) * 100));

const seats = z
  .string()
  .trim()
  .regex(/^[1-9]\d*$/, 'Enter a whole number of seats, 1 or more')
  .refine(atMostSeats, SEATS_LIMIT)
  .transform(Number);

// "2099-03-01T18:30" from a datetime-local field is the admin's local time.
const startsAt = z
  .string()
  .min(1, 'Choose a start time')
  .refine((value) => new Date(value).getTime() > Date.now(), 'Start time must be in the future')
  .transform((value) => new Date(value).toISOString());

// How many seats to add: a whole number, 1 or more.
export const addSeatsFormSchema = z.object({
  seats: z
    .string()
    .trim()
    .regex(/^[1-9]\d*$/, 'Enter a whole number, 1 or more')
    .refine(atMostSeats, SEATS_LIMIT)
    .transform(Number)
    .pipe(addSeatsSchema.shape.seats),
});
export type AddSeatsForm = z.input<typeof addSeatsFormSchema>;

const fields = {
  code: createEventSchema.shape.code, // shown in capitals, 3 to 20 letters, numbers or hyphens
  name: text('Enter a name', 'Name is too long'),
  venue: text('Enter a venue', 'Venue is too long'),
  category: z.enum(EVENT_CATEGORIES),
  startsAt,
  price: rupees,
  description: createEventSchema.shape.description, // trimmed; empty becomes null
};

export const createEventFormSchema = z
  .object({ ...fields, seatsAvailable: seats })
  .pipe(createEventSchema);
export const updateEventFormSchema = z.object(fields).pipe(updateEventSchema);

export type CreateEventForm = z.input<typeof createEventFormSchema>;
export type UpdateEventForm = z.input<typeof updateEventFormSchema>;

// "2099-03-06T18:30" in the admin's own time zone, for a datetime-local field.
const toLocalInput = (iso: string) => {
  const date = new Date(iso);
  const part = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}`;
};

// Paise back to rupees: 50000 → "500", 49950 → "499.50".
const toRupees = (paise: number) =>
  paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);

export const emptyEventForm: CreateEventForm = {
  code: '',
  name: '',
  venue: '',
  category: 'concert',
  startsAt: '',
  price: '',
  description: '',
  seatsAvailable: '',
};

export const eventToForm = (event: PublicEvent): UpdateEventForm => ({
  code: event.code,
  name: event.name,
  venue: event.venue,
  category: event.category,
  startsAt: toLocalInput(event.startsAt),
  price: toRupees(event.price),
  description: event.description ?? '',
});

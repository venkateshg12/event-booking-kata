import { z } from 'zod';

// The most tickets one booking can have.
export const MAX_TICKETS = 7;

// The body of POST /api/events/:id/book: the event is in the URL.
export const bookTicketsSchema = z.object({
  tickets: z
    .number(`Choose a whole number of tickets from 1 to ${MAX_TICKETS}`)
    .int()
    .min(1)
    .max(MAX_TICKETS),
});
export type BookTicketsSchema = z.infer<typeof bookTicketsSchema>;

// The optional Idempotency-Key header: a repeat with the same key returns the
// first booking instead of booking again. Visible ASCII only, as headers are.
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const idempotencyKeySchema = z
  .string()
  .regex(
    /^[\x21-\x7e]{1,255}$/,
    'Idempotency-Key must be 1 to 255 visible characters, with no spaces',
  );

export const BOOKING_TABS = ['all', 'upcoming', 'past', 'cancelled'] as const;
export type BookingTab = (typeof BOOKING_TABS)[number];

export const myBookingsSchema = z.object({
  tab: z.enum(BOOKING_TABS, 'Tab must be all, upcoming, past or cancelled').default('all'),
  // B10: 10 a page; left out means page 1. The limit is the database's largest
  // whole number.
  page: z.coerce
    .number('Page must be a whole number, 1 or more')
    .int()
    .min(1)
    .max(2_147_483_647)
    .optional(),
});

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

// What the API sends back about a booking.
export type PublicBooking = {
  id: string;
  tickets: number;
  totalPrice: number; // in paise, fixed when booked
  status: BookingStatus;
  bookedAt: string; // ISO 8601
  cancelledAt: string | null;
  event: { id: string; code: string; name: string; venue: string; startsAt: string };
};

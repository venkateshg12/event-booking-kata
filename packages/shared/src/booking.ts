import { z } from 'zod';

// The most tickets one booking can have.
export const MAX_TICKETS = 7;

export const bookTicketsSchema = z.object({
  eventId: z.string().min(1),
  tickets: z.number().int().min(1).max(MAX_TICKETS),
});
export type BookTicketsSchema = z.infer<typeof bookTicketsSchema>;

export const BOOKING_TABS = ['all', 'upcoming', 'past', 'cancelled'] as const;
export type BookingTab = (typeof BOOKING_TABS)[number];

export const myBookingsSchema = z.object({
  tab: z.enum(BOOKING_TABS).default('all'),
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

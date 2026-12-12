import type { PublicBooking } from '@event-booking/shared';

export type BookingStatus = 'confirmed' | 'cancelled' | 'ended';

// Confirmed bookings of events that have started are "Ended" (DESIGN §5.8).
export const bookingStatus = (booking: PublicBooking, now: Date): BookingStatus => {
  if (booking.status === 'CANCELLED') return 'cancelled';
  return new Date(booking.event.startsAt) <= now ? 'ended' : 'confirmed';
};

// Only a confirmed booking of an event that has not started can be cancelled (B7).
export const canCancel = (booking: PublicBooking, now: Date) =>
  bookingStatus(booking, now) === 'confirmed';

import type { PublicEvent } from './event.js';

// X6, E15: what only admins see. Nothing here is stored: it is all worked out
// from the confirmed bookings.
export type AdminEvent = PublicEvent & {
  totalSeats: number; // seats available + tickets sold
  ticketsSold: number;
  revenue: number; // in paise: what was paid (E11)
  confirmedBookings: number;
};

// Over the upcoming events.
export type AdminStats = {
  upcomingEvents: number;
  ticketsSold: number;
  revenue: number; // in paise
  averageFill: number; // 0 to 1: the average of each event's sold / total
};

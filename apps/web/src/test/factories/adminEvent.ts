import type { AdminEvent, PublicEvent } from '@event-booking/shared';

export type Sales = Pick<AdminEvent, 'ticketsSold' | 'revenue' | 'confirmedBookings'>;

export const NO_SALES: Sales = { ticketsSold: 0, revenue: 0, confirmedBookings: 0 };

// What GET /api/admin/events gives for one event (E15): total = free + sold.
export const makeAdminEvent = (event: PublicEvent, sales: Sales = NO_SALES): AdminEvent => ({
  ...event,
  ...sales,
  totalSeats: event.seatsAvailable + sales.ticketsSold,
});

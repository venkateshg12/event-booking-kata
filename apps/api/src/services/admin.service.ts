import type { AdminEvent, AdminStats } from '@event-booking/shared';

import type { AdminRepository, EventWithSales } from '../repositories/admin.repository.js';
import { pageMeta } from '../utils/api/pageMeta.js';
import type { Clock } from '../utils/date/date.js';
import { PAGE_SIZE, toPublicEvent, type SearchQuery } from './event.service.js';

export type AdminDeps = { admin: AdminRepository; clock: Clock };

// E15: nothing is stored. A booking moves seats from available to sold, a
// cancel moves them back, so their sum only changes when seats are added.
const totalSeats = (event: EventWithSales) => event.seatsAvailable + event.ticketsSold;

const toAdminEvent = (event: EventWithSales): AdminEvent => ({
  ...toPublicEvent(event, event.ticketsSold),
  totalSeats: totalSeats(event),
  ticketsSold: event.ticketsSold,
  revenue: event.revenue,
  confirmedBookings: event.confirmedBookings,
});

// An event with no seats at all (only a row written by hand) is empty, not NaN.
const fill = (event: EventWithSales) =>
  totalSeats(event) === 0 ? 0 : event.ticketsSold / totalSeats(event);

// Never cached: an admin must see a booking the moment it is made.
export function createAdminService({ admin, clock }: AdminDeps) {
  return {
    async events({ page, sort = 'date', ...filters }: SearchQuery) {
      const skip = (page - 1) * PAGE_SIZE;
      const { events, total } = await admin.search(filters, clock(), skip, PAGE_SIZE, sort);
      return { events: events.map(toAdminEvent), meta: pageMeta(page, PAGE_SIZE, total) };
    },

    async stats(): Promise<AdminStats> {
      const events = await admin.upcoming(clock());
      const sum = (of: (event: EventWithSales) => number) =>
        events.reduce((total, event) => total + of(event), 0);
      return {
        upcomingEvents: events.length,
        ticketsSold: sum((event) => event.ticketsSold),
        revenue: sum((event) => event.revenue),
        averageFill: events.length === 0 ? 0 : sum(fill) / events.length,
      };
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;

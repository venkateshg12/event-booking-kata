import type { EventCategory, SearchEventsSchema } from '@event-booking/shared';

import { CONFLICT } from '../constants/http.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../utils/errors/appError.js';

export const CODE_TAKEN = 'Event code is already used';

export type NewEvent = {
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  price: number;
  seatsAvailable: number;
};

export type EventRecord = NewEvent & { id: string; deletedAt: Date | null };

export type EventDetails = Omit<NewEvent, 'seatsAvailable'>;

export type EventFilters = Omit<SearchEventsSchema, 'page'>;

export interface EventRepository {
  create(data: NewEvent): Promise<EventRecord>;
  /** Also returns deleted events. */
  findById(id: string): Promise<EventRecord | null>;
  /** Also returns deleted events, because their codes stay taken. */
  findByCode(code: string): Promise<EventRecord | null>;
  update(id: string, data: EventDetails): Promise<EventRecord>;
  /** Hides the event and cancels its confirmed bookings, together. */
  softDelete(id: string, deletedAt: Date): Promise<void>;
  addSeats(id: string, seats: number): Promise<EventRecord>;
  /** Upcoming, not deleted events that match every filter, earliest first. */
  search(
    filters: EventFilters,
    now: Date,
    skip: number,
    take: number,
  ): Promise<{ events: EventRecord[]; total: number }>;
}

// Two requests can both pass the service's check; the unique index stops one.
const rejectTakenCode = (error: unknown): never => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new AppError(CONFLICT, CODE_TAKEN);
  }
  throw error;
};

const contains = (text?: string) =>
  text ? { contains: text, mode: 'insensitive' as const } : undefined;

export const prismaEventRepository = (prisma: PrismaClient): EventRepository => ({
  create: (data) => prisma.event.create({ data }).catch(rejectTakenCode),
  findById: (id) => prisma.event.findUnique({ where: { id } }),
  findByCode: (code) => prisma.event.findUnique({ where: { code } }),
  update: (id, data) => prisma.event.update({ where: { id }, data }).catch(rejectTakenCode),
  async softDelete(id, deletedAt) {
    await prisma.$transaction([
      prisma.event.update({ where: { id }, data: { deletedAt } }),
      prisma.booking.updateMany({
        where: { eventId: id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: deletedAt },
      }),
    ]);
  },
  // `increment` adds inside the database, so two requests can't overwrite each other.
  addSeats: (id, seats) =>
    prisma.event.update({ where: { id }, data: { seatsAvailable: { increment: seats } } }),
  async search({ name, venue, category, from, to, minPrice, maxPrice }, now, skip, take) {
    // Prisma ignores any filter that is undefined.
    const where: Prisma.EventWhereInput = {
      deletedAt: null,
      name: contains(name),
      venue: contains(venue),
      category,
      startsAt: { gt: now, gte: from, lte: to },
      price: { gte: minPrice, lte: maxPrice },
    };

    const [events, total] = await prisma.$transaction([
      // `id` breaks ties, so an event never appears on two pages.
      prisma.event.findMany({ where, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], skip, take }),
      prisma.event.count({ where }),
    ]);
    return { events, total };
  },
});

// Not part of EventRepository: only the demo seed adds events in bulk. An
// event whose code is already taken (even a deleted one, E2) is skipped, not
// overwritten. Returns how many were new.
export const insertNewEvents = async (prisma: PrismaClient, events: NewEvent[]) =>
  (await prisma.event.createMany({ data: events, skipDuplicates: true })).count;

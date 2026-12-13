import {
  MAX_SEATS,
  type EventCategory,
  type EventSort,
  type EventTime,
  type SearchEventsSchema,
} from '@event-booking/shared';

import { CONFLICT } from '../constants/http.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { OutboxSignal } from '../jobs/outbox/signal.js';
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
  description?: string | null;
};

export type EventRecord = NewEvent & { id: string; deletedAt: Date | null };

export type EventDetails = Omit<NewEvent, 'seatsAvailable'>;

export type EventFilters = Omit<SearchEventsSchema, 'page' | 'sort'>;

// Why a change was not made. The change itself checks again, so an event that
// started or was deleted after the service looked is never changed.
export type ChangeRefusal = 'notFound' | 'started' | 'tooManySeats';

// What changes with every booking: the seats left, and the tickets in
// confirmed bookings (E16).
export type LiveSeats = { available: number; sold: number };

export interface EventRepository {
  create(data: NewEvent): Promise<EventRecord>;
  /** Also returns deleted events. */
  findById(id: string): Promise<EventRecord | null>;
  /** Also returns deleted events, because their codes stay taken. */
  findByCode(code: string): Promise<EventRecord | null>;
  /** Only an event that is there and starts after `now`. */
  update(id: string, data: EventDetails, now: Date): Promise<EventRecord | ChangeRefusal>;
  /**
   * Hides the event and cancels its confirmed bookings, together. Only an
   * event that is there and has not started by `deletedAt`.
   */
  softDelete(id: string, deletedAt: Date): Promise<ChangeRefusal | undefined>;
  /** Only an event that is there and starts after `now`, up to MAX_SEATS in all. */
  addSeats(id: string, seats: number, now: Date): Promise<EventRecord | ChangeRefusal>;
  /** Upcoming, not deleted events that match every filter, in the order asked (E14). */
  search(
    filters: EventFilters,
    now: Date,
    skip: number,
    take: number,
    sort: EventSort,
  ): Promise<{ events: EventRecord[]; total: number }>;
  /**
   * The seats and sales now, by id, for the events that are there and not
   * deleted (backend/caching §2). Read next to the cached events, never cached.
   */
  seatsFor(ids: string[]): Promise<Map<string, LiveSeats>>;
}

// Two requests can both pass the service's check; the unique index stops one.
const rejectTakenCode = (error: unknown): never => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new AppError(CONFLICT, CODE_TAKEN);
  }
  throw error;
};

// E14. Ties go by start time, then id, so an event never appears on two
// pages. `name` is citext, so it sorts ignoring case.
const FIRST_BY: Record<EventSort, Prisma.EventOrderByWithRelationInput[]> = {
  date: [],
  'price-asc': [{ price: 'asc' }],
  'price-desc': [{ price: 'desc' }],
  name: [{ name: 'asc' }],
};
// Past events (E18) run the other way in time: latest first.
export const orderBy = (
  sort: EventSort,
  time: EventTime = 'upcoming',
): Prisma.EventOrderByWithRelationInput[] => [
  ...FIRST_BY[sort],
  { startsAt: time === 'past' ? 'desc' : 'asc' },
  { id: 'asc' },
];

const contains = (text?: string) =>
  text ? { contains: text, mode: 'insensitive' as const } : undefined;

// Upcoming events start after `now`; the rest have started. The dates asked for
// narrow that, and never widen it: in the past view `to` stops at `now`.
const startsWithin = (now: Date, time: EventTime, from?: Date, to?: Date) =>
  time === 'past' ? { gte: from, lte: to && to < now ? to : now } : { gt: now, gte: from, lte: to };

// Upcoming (or past), not deleted events that match every filter (E10). Prisma
// ignores any filter that is undefined.
export const searchWhere = (
  { name, venue, category, from, to, minPrice, maxPrice }: EventFilters,
  now: Date,
  time: EventTime = 'upcoming',
): Prisma.EventWhereInput => ({
  deletedAt: null,
  name: contains(name),
  venue: contains(venue),
  category,
  startsAt: startsWithin(now, time, from, to),
  price: { gte: minPrice, lte: maxPrice },
});

// The rows a change may touch: there, and not started yet.
const changeable = (id: string, now: Date) => ({ id, deletedAt: null, startsAt: { gt: now } });

// Deleting an event that had bookings owes their bookers an email: the
// outbox row goes in with the delete (backend/background-jobs §3).
export const prismaEventRepository = (
  prisma: PrismaClient,
  signal?: OutboxSignal,
): EventRepository => ({
  create: (data) => prisma.event.create({ data }).catch(rejectTakenCode),
  findById: (id) => prisma.event.findUnique({ where: { id } }),
  findByCode: (code) => prisma.event.findUnique({ where: { code } }),

  async update(id, data, now) {
    const { count } = await prisma.event
      .updateMany({ where: changeable(id, now), data })
      .catch(rejectTakenCode);
    return count === 0
      ? whyRefused(prisma, id, now)
      : prisma.event.findUniqueOrThrow({ where: { id } });
  },

  async softDelete(id, deletedAt) {
    let emailed = false;
    const refused = await prisma.$transaction(async (tx) => {
      const { count } = await tx.event.updateMany({
        where: changeable(id, deletedAt),
        data: { deletedAt },
      });
      if (count === 0) return whyRefused(tx, id, deletedAt);
      // cancelledAt = deletedAt marks the bookings this delete cancelled.
      const cancelled = await tx.booking.updateMany({
        where: { eventId: id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: deletedAt },
      });
      if (cancelled.count > 0) {
        await tx.outboxMessage.create({
          data: { type: 'event.cancelled', payload: { eventId: id } },
        });
        emailed = true;
      }
      return undefined;
    });
    if (emailed) signal?.notify();
    return refused;
  },

  // `increment` adds inside the database, so two requests can't overwrite
  // each other, and the total is checked in the same step.
  async addSeats(id, seats, now) {
    const { count } = await prisma.event.updateMany({
      where: { ...changeable(id, now), seatsAvailable: { lte: MAX_SEATS - seats } },
      data: { seatsAvailable: { increment: seats } },
    });
    return count === 0
      ? whyRefused(prisma, id, now)
      : prisma.event.findUniqueOrThrow({ where: { id } });
  },

  async search(filters, now, skip, take, sort) {
    const where = searchWhere(filters, now);

    const [events, total] = await prisma.$transaction([
      prisma.event.findMany({ where, orderBy: orderBy(sort), skip, take }),
      prisma.event.count({ where }),
    ]);
    return { events, total };
  },

  async seatsFor(ids) {
    if (ids.length === 0) return new Map();
    // Seats and sales are two reads. In one snapshot, a booking between them
    // is never counted twice or not at all (as for the admin, E15).
    return prisma.$transaction(
      async (tx) => {
        const rows = await tx.event.findMany({
          where: { id: { in: ids }, deletedAt: null },
          select: { id: true, seatsAvailable: true },
        });
        const sales = await tx.booking.groupBy({
          by: ['eventId'],
          where: { eventId: { in: ids }, status: 'CONFIRMED' },
          _sum: { tickets: true },
        });
        const sold = new Map(sales.map((group) => [group.eventId, group._sum.tickets ?? 0]));
        return new Map(
          rows.map((row) => [
            row.id,
            { available: row.seatsAvailable, sold: sold.get(row.id) ?? 0 },
          ]),
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );
  },
});

// Read after a change found no row to change, to say why.
async function whyRefused(
  db: Pick<PrismaClient, 'event'>,
  id: string,
  now: Date,
): Promise<ChangeRefusal> {
  const event = await db.event.findUnique({ where: { id } });
  if (!event || event.deletedAt) return 'notFound';
  return event.startsAt <= now ? 'started' : 'tooManySeats';
}

// Not part of EventRepository: only the demo seed adds events in bulk. An
// event whose code is already taken (even a deleted one, E2) is skipped, not
// overwritten. Returns how many were new.
export const insertNewEvents = async (prisma: PrismaClient, events: NewEvent[]) =>
  (await prisma.event.createMany({ data: events, skipDuplicates: true })).count;

import type {
  CreateEventSchema,
  EventSort,
  PublicEvent,
  SearchEventsSchema,
  UpdateEventSchema,
} from '@event-booking/shared';

import { BAD_REQUEST, CONFLICT, NOT_FOUND } from '../constants/http.js';
import {
  CODE_TAKEN,
  type ChangeRefusal,
  type EventRecord,
  type EventRepository,
} from '../repositories/event.repository.js';
import { pageMeta } from '../utils/api/pageMeta.js';
import { filtersKey } from '../utils/cache/keys.js';
import type { Cache } from '../utils/cache/types.js';
import type { Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { AppError } from '../utils/errors/appError.js';
import { isSellingFast } from '../utils/events/sellingFast.js';

export type EventDeps = {
  events: EventRepository;
  clock: Clock;
  cache: Cache;
};

export const PAGE_SIZE = 12;
// backend/caching §4. The list shows upcoming events only, so an event that
// starts drops off within a minute; one event shows a started one too.
const LIST_TTL_SECONDS = 60;
const EVENT_TTL_SECONDS = 5 * 60;
const NOT_FOUND_MESSAGE = 'Event not found';
const STARTED_MESSAGE = 'This event has already started';

const refusals: Record<ChangeRefusal, [typeof NOT_FOUND | typeof CONFLICT, string]> = {
  notFound: [NOT_FOUND, NOT_FOUND_MESSAGE],
  started: [CONFLICT, STARTED_MESSAGE],
  tooManySeats: [CONFLICT, 'An event can have at most 1,000,000 seats'],
};

// The repository checks again as it writes: the event may have started, or
// been deleted, since the service looked.
const isRefusal = (result: unknown): result is ChangeRefusal => typeof result === 'string';
const changed = <T extends object | undefined>(result: T | ChangeRefusal): T => {
  if (isRefusal(result)) throw new AppError(...refusals[result]);
  return result;
};

// What is cached: everything but the seats and "selling fast", which change
// with every booking and are always read live (backend/caching §2).
type CachedEvent = Omit<PublicEvent, 'seatsAvailable' | 'sellingFast'>;

const toCachedEvent = (event: EventRecord): CachedEvent => ({
  id: event.id,
  code: event.code,
  name: event.name,
  venue: event.venue,
  category: event.category,
  startsAt: event.startsAt.toISOString(),
  price: event.price,
  description: event.description ?? null,
});

// `sold` is the tickets in confirmed bookings, read now. Only the yes or no
// leaves the server (E16).
export const toPublicEvent = (event: EventRecord, sold: number): PublicEvent => ({
  ...toCachedEvent(event),
  seatsAvailable: event.seatsAvailable,
  sellingFast: isSellingFast(event.seatsAvailable, sold),
});

// The sort may be left out: soonest first.
export type SearchQuery = Omit<SearchEventsSchema, 'sort'> & { sort?: EventSort };

export function createEventService({ events, clock, cache }: EventDeps) {
  const hasStarted = (startsAt: Date) => startsAt <= clock();

  const assertInFuture = (startsAt: Date) =>
    appAssert(!hasStarted(startsAt), BAD_REQUEST, 'Start time must be in the future');

  // `ownId` lets an event keep its own code when it is updated.
  const assertCodeFree = async (code: string, ownId?: string) => {
    const other = await events.findByCode(code);
    appAssert(!other || other.id === ownId, CONFLICT, CODE_TAKEN);
  };

  // Only an event that exists and hasn't started can be changed.
  const assertCanChange = async (id: string) => {
    const event = await events.findById(id);
    appAssert(event && !event.deletedAt, NOT_FOUND, NOT_FOUND_MESSAGE);
    appAssert(!hasStarted(event.startsAt), CONFLICT, STARTED_MESSAGE);
  };

  // From the cache when it can give a key (Redis up), else straight from
  // the database.
  const cached = async <T>(parts: string[], ttlSeconds: number, load: () => Promise<T>) => {
    const key = await cache.key('events', ...parts);
    return key ? cache.getOrSet(key, ttlSeconds, load) : load();
  };

  // The live seats, read by id. An event with no live row was deleted after
  // it was cached (its bump lost to a Redis outage): it is left out.
  const withSeats = async (found: CachedEvent[]): Promise<PublicEvent[]> => {
    const seats = await events.seatsFor(found.map((event) => event.id));
    return found.flatMap((event) => {
      const live = seats.get(event.id);
      if (!live) return [];
      const sellingFast = isSellingFast(live.available, live.sold);
      // An entry cached before descriptions existed has none.
      const description = event.description ?? null;
      return [{ ...event, description, seatsAvailable: live.available, sellingFast }];
    });
  };

  // The reply to a change: the row just written, with its sales.
  const toReply = async (event: EventRecord) => {
    const live = await events.seatsFor([event.id]);
    return toPublicEvent(event, live.get(event.id)?.sold ?? 0);
  };

  // After every change to a cached field, once the database has it. Seats
  // are not cached, so add-seats, booking and cancelling don't bump.
  const invalidate = () => cache.bump('events');

  return {
    async create(data: CreateEventSchema) {
      assertInFuture(data.startsAt);
      await assertCodeFree(data.code);
      const event = await events.create(data);
      await invalidate();
      return toPublicEvent(event, 0); // new: nothing is booked yet
    },

    async update(id: string, data: UpdateEventSchema) {
      await assertCanChange(id);
      assertInFuture(data.startsAt);
      await assertCodeFree(data.code, id);
      const event = changed(await events.update(id, data, clock()));
      await invalidate();
      return toReply(event);
    },

    // A soft delete: the row stays, so its code stays taken.
    async remove(id: string) {
      await assertCanChange(id);
      changed(await events.softDelete(id, clock()));
      await invalidate();
    },

    async addSeats(id: string, seats: number) {
      await assertCanChange(id);
      return toReply(changed(await events.addSeats(id, seats, clock())));
    },

    // One event, for anyone (E12). A started event is still returned, so old
    // links and My bookings keep working; a deleted or unknown one is 404.
    // Ids are plain text, so a malformed id is just not found.
    // "Not found" is not cached, so a new event is never hidden.
    async get(id: string) {
      const event = await cached(['one', id], EVENT_TTL_SECONDS, async () => {
        const found = await events.findById(id);
        return found && !found.deletedAt ? toCachedEvent(found) : null;
      });
      const [live] = event ? await withSeats([event]) : [];
      appAssert(live, NOT_FOUND, NOT_FOUND_MESSAGE);
      return live;
    },

    // The plain list is a search with no filters, and shares its entries
    // with a search whose filters are all empty.
    async search({ page, sort = 'date', ...filters }: SearchQuery) {
      const skip = (page - 1) * PAGE_SIZE;
      const hash = filtersKey(filters);
      // The order is part of the key. Soonest first, the usual one, is not named.
      const parts = [
        ...(hash ? ['search', hash] : ['list']),
        ...(sort === 'date' ? [] : [sort]),
        String(page),
      ];
      const { events: found, total } = await cached(parts, LIST_TTL_SECONDS, async () => {
        const result = await events.search(filters, clock(), skip, PAGE_SIZE, sort);
        return { events: result.events.map(toCachedEvent), total: result.total };
      });

      return { events: await withSeats(found), meta: pageMeta(page, PAGE_SIZE, total) };
    },
  };
}

export type EventService = ReturnType<typeof createEventService>;

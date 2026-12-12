import type {
  CreateEventSchema,
  PageMeta,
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
import type { Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { AppError } from '../utils/errors/appError.js';

export type EventDeps = {
  events: EventRepository;
  clock: Clock;
};

const PAGE_SIZE = 12;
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

const toPublicEvent = (event: EventRecord): PublicEvent => ({
  id: event.id,
  code: event.code,
  name: event.name,
  venue: event.venue,
  category: event.category,
  startsAt: event.startsAt.toISOString(),
  price: event.price,
  seatsAvailable: event.seatsAvailable,
});

export function createEventService({ events, clock }: EventDeps) {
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

  return {
    async create(data: CreateEventSchema) {
      assertInFuture(data.startsAt);
      await assertCodeFree(data.code);
      return toPublicEvent(await events.create(data));
    },

    async update(id: string, data: UpdateEventSchema) {
      await assertCanChange(id);
      assertInFuture(data.startsAt);
      await assertCodeFree(data.code, id);
      return toPublicEvent(changed(await events.update(id, data, clock())));
    },

    // A soft delete: the row stays, so its code stays taken.
    async remove(id: string) {
      await assertCanChange(id);
      changed(await events.softDelete(id, clock()));
    },

    async addSeats(id: string, seats: number) {
      await assertCanChange(id);
      return toPublicEvent(changed(await events.addSeats(id, seats, clock())));
    },

    // One event, for anyone (E12). A started event is still returned, so old
    // links and My bookings keep working; a deleted or unknown one is 404.
    // Ids are plain text, so a malformed id is just not found.
    async get(id: string) {
      const event = await events.findById(id);
      appAssert(event && !event.deletedAt, NOT_FOUND, NOT_FOUND_MESSAGE);
      return toPublicEvent(event);
    },

    // The plain list is a search with no filters.
    async search({ page, ...filters }: SearchEventsSchema) {
      const skip = (page - 1) * PAGE_SIZE;
      const { events: found, total } = await events.search(filters, clock(), skip, PAGE_SIZE);

      return {
        events: found.map(toPublicEvent),
        meta: {
          page,
          pageSize: PAGE_SIZE,
          total,
          totalPages: Math.ceil(total / PAGE_SIZE),
        } satisfies PageMeta,
      };
    },
  };
}

export type EventService = ReturnType<typeof createEventService>;

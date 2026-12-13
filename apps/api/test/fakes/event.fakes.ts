import { randomUUID } from 'node:crypto';

import { MAX_SEATS } from '@event-booking/shared';

import type {
  ChangeRefusal,
  EventRecord,
  EventRepository,
} from '../../src/repositories/event.repository.js';
import type { EventDeps } from '../../src/services/event.service.js';
import { createMemoryCache } from '../../src/utils/cache/memoryCache.js';
import type { Cache } from '../../src/utils/cache/types.js';

// In-memory versions of everything the event service needs.
export function createFakeEventDeps() {
  const records: EventRecord[] = [];
  // Tickets in confirmed bookings, by event id (E16).
  const sold = new Map<string, number>();
  let now = new Date();
  // How often each read reached the "database", to see what the cache saved.
  const calls = { findById: 0, search: 0, seatsFor: 0 };

  const find = (id: string) => records.find((event) => event.id === id)!;

  // Like the real update's conditions: there, and not started by `at`.
  const refusal = (id: string, at: Date): ChangeRefusal | undefined => {
    const event = records.find((record) => record.id === id);
    if (!event || event.deletedAt) return 'notFound';
    if (event.startsAt <= at) return 'started';
    return undefined;
  };

  const events: EventRepository = {
    async create(data) {
      const event: EventRecord = { id: randomUUID(), deletedAt: null, ...data };
      records.push(event);
      return { ...event };
    },
    async findById(id) {
      calls.findById += 1;
      const event = records.find((record) => record.id === id);
      return event ? { ...event } : null;
    },
    // Includes deleted events: their codes stay taken.
    async findByCode(code) {
      const event = records.find((record) => record.code === code);
      return event ? { ...event } : null;
    },
    async update(id, data, at) {
      return refusal(id, at) ?? { ...Object.assign(find(id), data) };
    },
    async softDelete(id, deletedAt) {
      const refused = refusal(id, deletedAt);
      if (!refused) find(id).deletedAt = deletedAt;
      return refused;
    },
    async addSeats(id, seats, at) {
      const refused = refusal(id, at);
      if (refused) return refused;
      const event = find(id);
      if (event.seatsAvailable + seats > MAX_SEATS) return 'tooManySeats';
      event.seatsAvailable += seats;
      return { ...event };
    },
    // Upcoming events only, earliest first. Filtering and paging are tested
    // against the real database.
    async search(_filters, at, skip, take) {
      calls.search += 1;
      const upcoming = records
        .filter((event) => !event.deletedAt && event.startsAt > at)
        .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
      return {
        events: upcoming.slice(skip, skip + take).map((e) => ({ ...e })),
        total: upcoming.length,
      };
    },
    async seatsFor(ids) {
      calls.seatsFor += 1;
      return new Map(
        records
          .filter((event) => ids.includes(event.id) && !event.deletedAt)
          .map((event) => [
            event.id,
            { available: event.seatsAvailable, sold: sold.get(event.id) ?? 0 },
          ]),
      );
    },
  };

  // The memory cache on the same clock, with no jitter; bumps are counted.
  const memory = createMemoryCache({ now: () => now.getTime(), random: () => 0.5 });
  const bumps = { count: 0 };
  const cache: Cache = {
    getOrSet: (key, ttl, load) => memory.getOrSet(key, ttl, load),
    key: (namespace, ...parts) => memory.key(namespace, ...parts),
    bump: async (namespace) => {
      bumps.count += 1;
      await memory.bump(namespace);
    },
  };

  const deps: EventDeps = { events, clock: () => now, cache };

  return {
    deps,
    records,
    sold,
    calls,
    bumps,
    now: () => now,
    advanceTime(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

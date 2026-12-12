import { randomUUID } from 'node:crypto';

import { MAX_SEATS } from '@event-booking/shared';

import type {
  ChangeRefusal,
  EventRecord,
  EventRepository,
} from '../../src/repositories/event.repository.js';
import type { EventDeps } from '../../src/services/event.service.js';

// In-memory versions of everything the event service needs.
export function createFakeEventDeps() {
  const records: EventRecord[] = [];
  let now = new Date();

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
    // Filtering and paging are tested against the real database.
    search: async () => ({ events: [], total: 0 }),
  };

  const deps: EventDeps = { events, clock: () => now };

  return {
    deps,
    records,
    now: () => now,
    advanceTime(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

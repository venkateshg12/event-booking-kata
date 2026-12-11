import { randomUUID } from 'node:crypto';

import type { EventRecord, EventRepository } from '../../src/repositories/event.repository.js';
import type { EventDeps } from '../../src/services/event.service.js';

// In-memory versions of everything the event service needs.
export function createFakeEventDeps() {
  const records: EventRecord[] = [];
  let now = new Date();

  const find = (id: string) => records.find((event) => event.id === id)!;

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
    async update(id, data) {
      return { ...Object.assign(find(id), data) };
    },
    async softDelete(id, deletedAt) {
      find(id).deletedAt = deletedAt;
    },
    async addSeats(id, seats) {
      const event = find(id);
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

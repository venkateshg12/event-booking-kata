import { beforeEach, describe, expect, it } from 'vitest';

import { createEventService } from '../../src/services/event.service.js';
import { noCache } from '../../src/utils/cache/noCache.js';
import { createFakeEventDeps } from '../fakes/event.fakes.js';

// backend/caching: the event list, search and event page come from the cache;
// seat counts never do.
const DAY_MS = 24 * 60 * 60 * 1000;
const SECOND = 1000;

let fakes: ReturnType<typeof createFakeEventDeps>;
let events: ReturnType<typeof createEventService>;

beforeEach(() => {
  fakes = createFakeEventDeps();
  events = createEventService(fakes.deps);
});

const fromNow = (ms: number) => new Date(fakes.now().getTime() + ms);

let codes = 0;
const newEvent = (changes: object = {}) => ({
  code: `ROCK-${++codes}`,
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert' as const,
  startsAt: fromNow(30 * DAY_MS),
  price: 50000,
  seatsAvailable: 100,
  ...changes,
});

// What an update may change: everything except the seats.
const details = (event: ReturnType<typeof newEvent>) => ({
  code: event.code,
  name: event.name,
  venue: event.venue,
  category: event.category,
  startsAt: event.startsAt,
  price: event.price,
});

// A booking or a cancel, as the booking repository makes it: only seats change.
const setSeats = (id: string, seats: number) => {
  fakes.records.find((event) => event.id === id)!.seatsAvailable = seats;
};

const list = () => events.search({ page: 1 });

describe('the list and search (C3)', () => {
  it('reads the events once, then from the cache', async () => {
    await events.create(newEvent());

    const first = await list();
    const second = await list();

    expect(fakes.calls.search).toBe(1);
    expect(second).toEqual(first);
    expect(second.events).toHaveLength(1);
  });

  it('caches each page and each set of filters apart', async () => {
    await list();
    await events.search({ page: 2 });
    await events.search({ page: 1, venue: 'Hall' });
    await events.search({ page: 1, venue: 'Hall' });

    expect(fakes.calls.search).toBe(3);
  });

  // E14: the order is part of the key.
  it('caches each sort apart, for the list and for a search', async () => {
    const all = async () => {
      await list();
      await events.search({ page: 1, sort: 'name' });
      await events.search({ page: 1, sort: 'price-asc' });
      await events.search({ page: 1, sort: 'price-desc' });
      await events.search({ page: 1, venue: 'Hall' });
      await events.search({ page: 1, venue: 'Hall', sort: 'name' });
    };

    await all();
    expect(fakes.calls.search).toBe(6);

    await all();
    expect(fakes.calls.search).toBe(6);
  });

  it('shares one entry between no sort and sort=date', async () => {
    await list();
    await events.search({ page: 1, sort: 'date' });

    expect(fakes.calls.search).toBe(1);
  });

  it('shares one entry between the list and a search with only empty filters', async () => {
    await list();
    await events.search({ page: 1, name: '', venue: '' });

    expect(fakes.calls.search).toBe(1);
  });

  it('always shows the live seat count (C2)', async () => {
    const { id } = await events.create(newEvent());
    await list();

    setSeats(id, 97);
    const after = await list();

    expect(fakes.calls.search).toBe(1);
    expect(after.events[0]).toMatchObject({ id, seatsAvailable: 97 });
  });

  it('keeps the page meta with the events', async () => {
    for (let n = 0; n < 13; n++) await events.create(newEvent());

    await list();
    const cached = await list();

    expect(cached.meta).toEqual({ page: 1, pageSize: 12, total: 13, totalPages: 2 });
  });

  it('loads again after 60 s, and not before', async () => {
    await list();

    fakes.advanceTime(59 * SECOND);
    await list();
    expect(fakes.calls.search).toBe(1);

    fakes.advanceTime(2 * SECOND);
    await list();
    expect(fakes.calls.search).toBe(2);
  });

  it('never shows a deleted event, even if its bump was lost', async () => {
    const { id } = await events.create(newEvent());
    await list();

    fakes.records.find((event) => event.id === id)!.deletedAt = fakes.now();

    expect((await list()).events).toEqual([]);
  });
});

describe('one event (C3)', () => {
  it('reads it once, then from the cache', async () => {
    const { id } = await events.create(newEvent());
    const reads = fakes.calls.findById;

    const first = await events.get(id);
    const second = await events.get(id);

    expect(fakes.calls.findById - reads).toBe(1);
    expect(second).toEqual(first);
  });

  it('always shows the live seat count (C2)', async () => {
    const { id } = await events.create(newEvent());
    await events.get(id);

    setSeats(id, 3);

    await expect(events.get(id)).resolves.toMatchObject({ id, seatsAvailable: 3 });
  });

  it('loads again after 5 minutes, and not before', async () => {
    const { id } = await events.create(newEvent());
    await events.get(id);
    const reads = fakes.calls.findById;

    fakes.advanceTime(299 * SECOND);
    await events.get(id);
    expect(fakes.calls.findById).toBe(reads);

    fakes.advanceTime(2 * SECOND);
    await events.get(id);
    expect(fakes.calls.findById).toBe(reads + 1);
  });

  it('does not cache "not found"', async () => {
    await expect(events.get('missing')).rejects.toMatchObject({ statusCode: 404 });
    await expect(events.get('missing')).rejects.toMatchObject({ statusCode: 404 });

    expect(fakes.calls.findById).toBe(2);
  });

  it('is 404 at once when deleted, even if its bump was lost', async () => {
    const { id } = await events.create(newEvent());
    await events.get(id);

    fakes.records.find((event) => event.id === id)!.deletedAt = fakes.now();

    await expect(events.get(id)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('invalidation (C4)', () => {
  it('bumps after a create, so the new event is listed at once', async () => {
    await list();

    await events.create(newEvent());

    expect(fakes.bumps.count).toBe(1);
    expect((await list()).events).toHaveLength(1);
  });

  it('bumps after an update, so the new name is listed at once', async () => {
    const input = newEvent();
    const { id } = await events.create(input);
    await list();
    await events.get(id);
    const before = fakes.bumps.count;

    await events.update(id, { ...details(input), name: 'Rock Morning' });

    expect(fakes.bumps.count).toBe(before + 1);
    expect((await list()).events[0]).toMatchObject({ name: 'Rock Morning' });
    await expect(events.get(id)).resolves.toMatchObject({ name: 'Rock Morning' });
  });

  it('bumps after a delete, so the event is gone from the list at once', async () => {
    const { id } = await events.create(newEvent());
    await list();
    const before = fakes.bumps.count;

    await events.remove(id);

    expect(fakes.bumps.count).toBe(before + 1);
    expect((await list()).events).toEqual([]);
  });

  it('does not bump for add-seats: seats are read live anyway', async () => {
    const { id } = await events.create(newEvent());
    await list();
    const before = fakes.bumps.count;

    await events.addSeats(id, 25);

    expect(fakes.bumps.count).toBe(before);
    expect((await list()).events[0]).toMatchObject({ seatsAvailable: 125 });
    expect(fakes.calls.search).toBe(1);
  });

  it('does not bump when the change is refused', async () => {
    const input = newEvent();
    const { id } = await events.create(input);
    await events.create(newEvent({ code: 'TAKEN-1' }));
    const before = fakes.bumps.count;

    await expect(events.create(newEvent({ code: 'TAKEN-1' }))).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(events.update('missing', details(input))).rejects.toMatchObject({
      statusCode: 404,
    });
    fakes.advanceTime(31 * DAY_MS); // the event has started
    await expect(events.remove(id)).rejects.toMatchObject({ statusCode: 409 });

    expect(fakes.bumps.count).toBe(before);
  });
});

describe('without a cache', () => {
  it('reads the database every time and still shows the events', async () => {
    events = createEventService({ ...fakes.deps, cache: noCache });
    const { id } = await events.create(newEvent());

    await list();
    const second = await list();
    await events.get(id);
    await events.get(id);

    expect(fakes.calls.search).toBe(2);
    expect(second.events[0]).toMatchObject({ id, seatsAvailable: 100 });
  });

  it("passes the database's error through", async () => {
    const error = new Error('database down');
    events = createEventService({
      ...fakes.deps,
      events: { ...fakes.deps.events, search: () => Promise.reject(error) },
    });

    await expect(list()).rejects.toBe(error);
  });
});

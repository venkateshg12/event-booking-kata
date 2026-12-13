import { beforeEach, describe, expect, it } from 'vitest';

import { createEventService } from '../../src/services/event.service.js';
import { createFakeEventDeps } from '../fakes/event.fakes.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let fakes: ReturnType<typeof createFakeEventDeps>;
let events: ReturnType<typeof createEventService>;

beforeEach(() => {
  fakes = createFakeEventDeps();
  events = createEventService(fakes.deps);
});

const fromNow = (ms: number) => new Date(fakes.now().getTime() + ms);

// What an update may change: everything except the seats.
const details = (changes: object = {}) => ({
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert' as const,
  startsAt: fromNow(30 * DAY_MS),
  price: 50000,
  ...changes,
});

const newEvent = (changes: object = {}) => ({ ...details(), seatsAvailable: 100, ...changes });

describe('create', () => {
  it('returns the event with the start time as an ISO string', async () => {
    const input = newEvent();

    const event = await events.create(input);

    expect(event).toMatchObject({
      code: 'ROCK-2027',
      seatsAvailable: 100,
      startsAt: input.startsAt.toISOString(),
    });
    expect(event).not.toHaveProperty('deletedAt');
  });

  it.each([
    ['in the past', -DAY_MS],
    ['right now', 0],
  ])('rejects a start time %s with 400 (E5)', async (_case, offset) => {
    await expect(events.create(newEvent({ startsAt: fromNow(offset) }))).rejects.toMatchObject({
      statusCode: 400,
      message: 'Start time must be in the future',
    });
    expect(fakes.records).toHaveLength(0);
  });

  it('rejects a code that is already used with 409 (E2)', async () => {
    await events.create(newEvent());

    await expect(events.create(newEvent())).rejects.toMatchObject({
      statusCode: 409,
      message: 'Event code is already used',
    });
  });

  it('keeps the code of a deleted event taken (E2)', async () => {
    const { id } = await events.create(newEvent());
    await events.remove(id);

    await expect(events.create(newEvent())).rejects.toMatchObject({ statusCode: 409 });
  });
});

// E12: one event for anyone. Checks only deletedAt, never the start time.
describe('get', () => {
  it('returns the public fields of an upcoming event', async () => {
    const { id } = await events.create(newEvent());

    const event = await events.get(id);

    expect(event).toEqual({
      id,
      code: 'ROCK-2027',
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: expect.any(String),
      price: 50000,
      seatsAvailable: 100,
      sellingFast: false,
      description: null,
    });
  });

  it('returns an event that has started', async () => {
    const { id } = await events.create(newEvent({ startsAt: fromNow(DAY_MS) }));
    fakes.advanceTime(2 * DAY_MS);

    await expect(events.get(id)).resolves.toMatchObject({ id });
  });

  it('throws 404 for a deleted event', async () => {
    const { id } = await events.create(newEvent());
    await events.remove(id);

    await expect(events.get(id)).rejects.toMatchObject({
      statusCode: 404,
      message: 'Event not found',
    });
  });

  it('throws 404 for an unknown id', async () => {
    await expect(events.get('no-such-id')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Event not found',
    });
  });
});

describe('update', () => {
  it('changes the details and leaves the seats alone (E6)', async () => {
    const { id } = await events.create(newEvent());

    const updated = await events.update(id, details({ name: 'Rock Morning', price: 0 }));

    expect(updated).toMatchObject({ name: 'Rock Morning', price: 0, seatsAvailable: 100 });
  });

  it("rejects another event's code with 409 (E2)", async () => {
    await events.create(newEvent({ code: 'JAZZ-1' }));
    const { id } = await events.create(newEvent());

    await expect(events.update(id, details({ code: 'JAZZ-1' }))).rejects.toMatchObject({
      statusCode: 409,
      message: 'Event code is already used',
    });
  });

  it('rejects moving the start time into the past with 400', async () => {
    const { id } = await events.create(newEvent());

    await expect(events.update(id, details({ startsAt: fromNow(-DAY_MS) }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe('addSeats', () => {
  it('adds to the seats available (E6)', async () => {
    const { id } = await events.create(newEvent());

    await expect(events.addSeats(id, 25)).resolves.toMatchObject({ seatsAvailable: 125 });
  });
});

describe('remove', () => {
  it('marks the event as deleted but keeps it (E8)', async () => {
    const { id } = await events.create(newEvent());

    await events.remove(id);

    expect(fakes.records).toHaveLength(1);
    expect(fakes.records[0]?.deletedAt).toEqual(fakes.now());
  });
});

const changes = [
  ['updated', (id: string) => events.update(id, details({ name: 'Changed' }))],
  ['deleted', (id: string) => events.remove(id)],
  ['given more seats', (id: string) => events.addSeats(id, 5)],
] as const;

describe.each(changes)('an event being %s', (_action, change) => {
  it('is rejected with 409 once the event has started (E7)', async () => {
    const { id } = await events.create(newEvent());
    // Exactly the start time already counts as started.
    fakes.advanceTime(30 * DAY_MS);

    await expect(change(id)).rejects.toMatchObject({
      statusCode: 409,
      message: 'This event has already started',
    });
    expect(fakes.records[0]).toMatchObject({
      name: 'Rock Night',
      seatsAvailable: 100,
      deletedAt: null,
    });
  });

  it('is rejected with 404 if the event was deleted', async () => {
    const { id } = await events.create(newEvent());
    await events.remove(id);

    await expect(change(id)).rejects.toMatchObject({
      statusCode: 404,
      message: 'Event not found',
    });
  });

  it('is rejected with 404 if the event does not exist', async () => {
    await expect(change('missing-id')).rejects.toMatchObject({ statusCode: 404 });
  });
});

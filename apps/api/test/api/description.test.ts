import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// X8, E17: an optional plain-text description, shown but never searched.

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'secret123';
const TOO_LONG = 'Description can be at most 2,000 characters';

let admin: Agent;

const details = (changes: object = {}) => ({
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert' as const,
  startsAt: new Date(Date.now() + 30 * DAY_MS).toISOString(),
  price: 50000,
  ...changes,
});

const create = (changes: object = {}) =>
  admin.post('/api/events').send({ ...details(changes), seatsAvailable: 100 });

const created = async (changes: object = {}) =>
  (await create(changes).expect(201)).body.data as { id: string; description: string | null };

const update = (id: string, changes: object = {}) =>
  admin.put(`/api/events/${id}`).send(details(changes));

const opened = async (id: string) =>
  (await request(app).get(`/api/events/${id}`).expect(200)).body.data;

const stored = async (id: string) =>
  (await prisma.event.findUniqueOrThrow({ where: { id } })).description;

const clear = async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

beforeEach(async () => {
  await clear();
  await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Admin',
      email: 'admin@example.com',
      password: PASSWORD,
      confirmPassword: PASSWORD,
    })
    .expect(201);
  await prisma.user.update({
    where: { email: 'admin@example.com' },
    data: { role: 'ADMIN', verified: true },
  });
  admin = request.agent(app);
  await admin
    .post('/api/auth/login')
    .send({ email: 'admin@example.com', password: PASSWORD })
    .expect(200);
});

afterAll(async () => {
  await clear();
  await prisma.$disconnect();
});

describe('creating with a description', () => {
  it('saves it trimmed, keeping the line breaks, and every read gives it', async () => {
    const { id, description } = await created({ description: '  Doors at 6.\n\nNo cameras.  ' });
    const expected = 'Doors at 6.\n\nNo cameras.';

    expect(description).toBe(expected);
    expect((await opened(id)).description).toBe(expected);
    const listed = (await request(app).get('/api/events').expect(200)).body.data[0];
    expect(listed.description).toBe(expected);
    const row = (await admin.get('/api/admin/events').expect(200)).body.data[0];
    expect(row.description).toBe(expected);
  });

  it.each([
    ['left out', {}],
    ['empty', { description: '' }],
    ['only spaces', { description: ' \n  ' }],
    ['null', { description: null }],
  ])('saves null when it is %s', async (_case, changes) => {
    const { id, description } = await created(changes);

    expect(description).toBeNull();
    expect(await stored(id)).toBeNull();
  });

  it('takes 2,000 characters, not counting the spaces around them', async () => {
    const { description } = await created({ description: `  ${'a'.repeat(2000)}  ` });

    expect(description).toHaveLength(2000);
  });

  it.each([
    ['2,001 characters', 'a'.repeat(2001), TOO_LONG],
    ['a number', 5, 'Description must be text'],
    [
      'a character the database cannot hold',
      'a\u0000b',
      'Description has a character that cannot be saved',
    ],
  ])('refuses %s with 400 on the field', async (_case, description, message) => {
    const res = await create({ description }).expect(400);

    expect(res.body.errors).toContainEqual(
      expect.objectContaining({ field: 'description', message }),
    );
    expect(await prisma.event.count()).toBe(0);
  });

  it('keeps HTML as the text it is', async () => {
    const html = '<img src=x onerror=alert(1)> <b>bold</b>';

    const { id } = await created({ description: html });

    expect((await opened(id)).description).toBe(html);
  });
});

describe('changing the description', () => {
  it('replaces it', async () => {
    const { id } = await created({ description: 'Old words' });

    const res = await update(id, { description: 'New words' }).expect(200);

    expect(res.body.data.description).toBe('New words');
    expect((await opened(id)).description).toBe('New words');
  });

  it.each([
    ['an empty one', ''],
    ['null', null],
  ])('clears it with %s', async (_case, description) => {
    const { id } = await created({ description: 'Old words' });

    const res = await update(id, { description }).expect(200);

    expect(res.body.data.description).toBeNull();
    expect(await stored(id)).toBeNull();
  });

  // A client that does not know the field must not wipe it.
  it('keeps it when the update does not mention it', async () => {
    const { id } = await created({ description: 'Old words' });

    const res = await update(id, { name: 'Rock Morning' }).expect(200);

    expect(res.body.data.description).toBe('Old words');
  });

  it('is kept by add-seats', async () => {
    const { id } = await created({ description: 'Old words' });

    const res = await admin.post(`/api/events/${id}/add-seats`).send({ seats: 1 }).expect(200);

    expect(res.body.data.description).toBe('Old words');
  });
});

describe('events from before the field, and search', () => {
  it('gives null for an event without one', async () => {
    const { id } = await prisma.event.create({
      data: { ...details(), startsAt: new Date(Date.now() + DAY_MS), seatsAvailable: 5 },
    });

    expect((await opened(id)).description).toBeNull();
  });

  it('does not search inside descriptions (E10)', async () => {
    await created({ description: 'Zanzibar' });

    for (const query of [{ name: 'Zanzibar' }, { venue: 'Zanzibar' }]) {
      const res = await request(app).get('/api/events/search').query(query).expect(200);
      expect(res.body.data).toEqual([]);
    }
  });
});

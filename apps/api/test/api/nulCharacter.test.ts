import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// Postgres text cannot hold the NUL character, so text with one in it must be
// refused as bad input (400), never fail in the database (500).

// A silent mailer, so tests don't print emails.
const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const NUL = 'a\u0000b';
const PASSWORD = 'secret123';
const account = {
  name: 'Admin',
  email: 'admin@example.com',
  password: PASSWORD,
  confirmPassword: PASSWORD,
};
const event = {
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert',
  startsAt: '2030-03-06T13:00:00.000Z',
  price: 50000,
  seatsAvailable: 100,
};

const clear = async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

let admin: ReturnType<typeof request.agent>;

beforeAll(async () => {
  await clear();
  await request(app).post('/api/auth/register').send(account).expect(201);
  await prisma.user.update({
    where: { email: account.email },
    data: { role: 'ADMIN', verified: true },
  });
  admin = request.agent(app);
  await admin
    .post('/api/auth/login')
    .send({ email: account.email, password: PASSWORD })
    .expect(200);
});

afterAll(async () => {
  await clear();
  await prisma.$disconnect();
});

const refused = async (reply: request.Test, field: string, label: string) => {
  const { status, body } = await reply;
  expect(status).toBe(400);
  expect(body.errors).toEqual([
    { field, message: `${label} has a character that cannot be saved` },
  ]);
};

describe('NUL in a query string', () => {
  it.each([
    ['/api/events/search', 'name', 'Name'],
    ['/api/events/search', 'venue', 'Venue'],
    ['/api/admin/events', 'name', 'Name'],
    ['/api/admin/events', 'venue', 'Venue'],
  ])('is a 400 for %s?%s=', async (path, field, label) => {
    await refused(admin.get(`${path}?${field}=a%00b`), field, label);
  });

  it('is not the same as the text "%00", which is searched for', async () => {
    await request(app).get('/api/events/search?name=%2500').expect(200);
  });
});

describe('NUL in a body', () => {
  it('is a 400 for a name when registering', async () => {
    await refused(
      request(app)
        .post('/api/auth/register')
        .send({ ...account, name: NUL, email: 'other@example.com' }),
      'name',
      'Name',
    );
  });

  it('is a 400 for a new name on the profile', async () => {
    await refused(admin.patch('/api/auth/me').send({ name: NUL }), 'name', 'Name');
  });

  it.each([
    ['name', 'Name'],
    ['venue', 'Venue'],
  ])("is a 400 for a new event's %s", async (field, label) => {
    await refused(admin.post('/api/events').send({ ...event, [field]: NUL }), field, label);
  });

  it('names a field that is nested', async () => {
    await refused(
      admin.post('/api/events').send({ ...event, extra: { notes: ['ok', NUL] } }),
      'extra.notes.1',
      'Notes',
    );
  });
});

describe('NUL in an address', () => {
  it.each([
    ['get', '/api/events/a%00b'],
    ['put', '/api/events/a%00b'],
    ['delete', '/api/events/a%00b'],
    ['post', '/api/events/a%00b/add-seats'],
    ['post', '/api/events/a%00b/book'],
    ['post', '/api/bookings/a%00b/cancel'],
  ] as const)('is a 400: %s %s', async (method, path) => {
    const res = await admin[method](path).send({ ...event, seats: 1, tickets: 1 });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      { message: 'The address has a character that cannot be saved' },
    ]);
  });
});

describe('an address that is not valid percent-encoding', () => {
  it('is a 400, not a 500', async () => {
    const res = await request(app).get('/api/events/%E0%A4%A');

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ message: 'The request could not be read' }]);
  });
});

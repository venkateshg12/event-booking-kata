import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  changePasswordSchema,
  emailSchema,
  googleAuthSchema,
  loginInSchema,
  registerSchema,
  resetPasswordSchema,
  updateNameSchema,
} from './auth.js';
import { bookTicketsSchema, myBookingsSchema } from './booking.js';
import {
  addSeatsSchema,
  adminEventsSchema,
  createEventSchema,
  searchEventsSchema,
  updateEventSchema,
} from './event.js';

// The API sends these messages to whoever called it (the brief asks for clear
// errors), so none may be Zod's own wording, such as
// "Invalid input: expected number, received string" or "Too small: expected …".
const zodWording = /^(Invalid|Too (small|big))\b|expected /;

const event = {
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert',
  startsAt: '2027-03-01T18:30:00.000Z',
  price: 50000,
  seatsAvailable: 100,
};

const cases: Array<[string, z.ZodType, unknown]> = [
  ['register: nothing sent', registerSchema, {}],
  ['register: wrong types', registerSchema, { name: 5, email: 5, password: 5, confirmPassword: 5 }],
  [
    'register: empty name, bad email',
    registerSchema,
    { name: ' ', email: 'nope', password: 'password-1', confirmPassword: 'password-1' },
  ],
  [
    'register: name too long',
    registerSchema,
    {
      name: 'a'.repeat(101),
      email: 'a@example.com',
      password: 'password-1',
      confirmPassword: 'password-1',
    },
  ],
  ['login: nothing sent', loginInSchema, {}],
  ['login: bad email', loginInSchema, { email: 'nope', password: 'x' }],
  ['email: nothing sent', emailSchema, {}],
  ['email: too long', emailSchema, { email: `${'a'.repeat(250)}@example.com` }],
  ['reset password: nothing sent', resetPasswordSchema, {}],
  ['google: nothing sent', googleAuthSchema, {}],
  ['book: nothing sent', bookTicketsSchema, {}],
  ['my bookings: unknown tab', myBookingsSchema, { tab: 'old' }],
  ['my bookings: bad page', myBookingsSchema, { page: 'two' }],
  ['create event: nothing sent', createEventSchema, {}],
  [
    'create event: wrong types',
    createEventSchema,
    { code: 1, name: 1, venue: 1, category: 1, startsAt: 1, price: '1', seatsAvailable: '1' },
  ],
  [
    'create event: bad values',
    createEventSchema,
    {
      ...event,
      code: 'x',
      category: 'party',
      startsAt: 'next friday',
      price: -1,
      seatsAvailable: 0,
    },
  ],
  [
    'create event: names too long',
    createEventSchema,
    { ...event, name: 'a'.repeat(101), venue: 'a'.repeat(101) },
  ],
  ['update event: nothing sent', updateEventSchema, {}],
  ['add seats: nothing sent', addSeatsSchema, {}],
  [
    'search: bad values',
    searchEventsSchema,
    {
      category: 'party',
      from: 'tomorrow',
      to: 'later',
      minPrice: 'cheap',
      maxPrice: '-1',
      page: '0',
    },
  ],
  ['profile: no name', updateNameSchema, { name: ' ' }],
  ['profile: name too long', updateNameSchema, { name: 'a'.repeat(101) }],
  ['change password: nothing sent', changePasswordSchema, {}],
  ['change password: short', changePasswordSchema, { currentPassword: '', password: 'short' }],
  ['event: description too long', updateEventSchema, { description: 'a'.repeat(2001) }],
  ['event: description not text', updateEventSchema, { description: 5 }],
  ['admin: bad when', adminEventsSchema, { when: 'yesterday' }],
  ['search: bad sort', searchEventsSchema, { sort: 'oldest' }],
  ['search: too big', searchEventsSchema, { minPrice: '99999999999', page: '99999999999' }],
];

describe('every message the API can send is written for people', () => {
  it.each(cases)('%s', (_case, schema, input) => {
    const issues = schema.safeParse(input).error?.issues ?? [];

    expect(issues.length).toBeGreaterThan(0);
    for (const { path, message } of issues) {
      expect(message, `field "${path.join('.')}"`).not.toMatch(zodWording);
    }
  });
});

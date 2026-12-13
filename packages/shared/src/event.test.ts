import { describe, expect, it } from 'vitest';

import {
  addSeatsSchema,
  createEventSchema,
  MAX_PRICE,
  MAX_SEATS,
  searchEventsSchema,
  updateEventSchema,
} from './event.js';

const validEvent = {
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert',
  startsAt: '2027-03-01T18:30:00.000Z',
  price: 50000, // paise
  seatsAvailable: 100,
};

const accepts = (changes: object) =>
  createEventSchema.safeParse({ ...validEvent, ...changes }).success;

describe('createEventSchema', () => {
  it('accepts a valid event and reads the start time as a date', () => {
    const event = createEventSchema.parse(validEvent);

    expect(event).toEqual({ ...validEvent, startsAt: new Date(validEvent.startsAt) });
  });

  describe('code (E1)', () => {
    it('is trimmed and stored uppercase', () => {
      const event = createEventSchema.parse({ ...validEvent, code: '  rock-2027 ' });

      expect(event.code).toBe('ROCK-2027');
    });

    it.each(['ABC', 'A'.repeat(20)])('accepts %j', (code) => {
      expect(accepts({ code })).toBe(true);
    });

    it.each(['AB', 'A'.repeat(21), 'ROCK 2027', 'ROCK_2027', '   '])('rejects %j', (code) => {
      expect(accepts({ code })).toBe(false);
    });
  });

  describe.each(['name', 'venue'])('%s (E3)', (field) => {
    it('accepts 1 to 100 characters', () => {
      expect(accepts({ [field]: 'a' })).toBe(true);
      expect(accepts({ [field]: 'a'.repeat(100) })).toBe(true);
    });

    it('rejects empty, only spaces, or more than 100 characters', () => {
      expect(accepts({ [field]: '' })).toBe(false);
      expect(accepts({ [field]: '   ' })).toBe(false);
      expect(accepts({ [field]: 'a'.repeat(101) })).toBe(false);
    });
  });

  describe('category (E3)', () => {
    it.each(['concert', 'conference', 'sports', 'theatre'])('accepts %s', (category) => {
      expect(accepts({ category })).toBe(true);
    });

    it('rejects anything else', () => {
      expect(accepts({ category: 'party' })).toBe(false);
    });
  });

  describe('price (E4)', () => {
    // 7 tickets at the highest price must still fit the database's whole number.
    it('accepts up to ₹30,00,000 (300,000,000 paise)', () => {
      expect(createEventSchema.safeParse({ ...validEvent, price: MAX_PRICE }).success).toBe(true);
      expect(MAX_PRICE).toBe(300_000_000);
      expect(MAX_PRICE * 7).toBeLessThanOrEqual(2_147_483_647);
    });

    it('says what the limit is when the price is over it', () => {
      const result = createEventSchema.safeParse({ ...validEvent, price: MAX_PRICE + 1 });
      expect(result.error?.issues[0]?.message).toBe('Price can be at most ₹30,00,000');
    });

    it('allows free events', () => {
      expect(accepts({ price: 0 })).toBe(true);
    });

    it.each([-1, 99.5, '500', 3_000_000_000])('rejects %j', (price) => {
      expect(accepts({ price })).toBe(false);
    });
  });

  describe('seats (E5)', () => {
    it('accepts up to 1,000,000 seats', () => {
      expect(
        createEventSchema.safeParse({ ...validEvent, seatsAvailable: MAX_SEATS }).success,
      ).toBe(true);
      expect(MAX_SEATS).toBe(1_000_000);
    });

    it.each([0, MAX_SEATS + 1, 1.5])('says what the rule is for %j', (seatsAvailable) => {
      const result = createEventSchema.safeParse({ ...validEvent, seatsAvailable });
      expect(result.error?.issues[0]?.message).toBe(
        'Seats must be a whole number from 1 to 1,000,000',
      );
    });

    it('accepts 1 seat', () => {
      expect(accepts({ seatsAvailable: 1 })).toBe(true);
    });

    it.each([0, -1, 1.5, 3_000_000_000])('rejects %j', (seatsAvailable) => {
      expect(accepts({ seatsAvailable })).toBe(false);
    });
  });

  it.each(['next friday', '', null])('rejects %j as a start time', (startsAt) => {
    expect(accepts({ startsAt })).toBe(false);
  });
});

describe('updateEventSchema', () => {
  it('drops seats, because an update cannot change them (E6)', () => {
    const update = updateEventSchema.parse({ ...validEvent, seatsAvailable: 999 });

    expect(update).not.toHaveProperty('seatsAvailable');
    expect(update.name).toBe(validEvent.name);
  });
});

describe('addSeatsSchema (E6)', () => {
  it('takes at most 1,000,000 at once, with the same message', () => {
    expect(addSeatsSchema.safeParse({ seats: MAX_SEATS }).success).toBe(true);
    expect(addSeatsSchema.safeParse({ seats: MAX_SEATS + 1 }).error?.issues[0]?.message).toBe(
      'Seats must be a whole number from 1 to 1,000,000',
    );
  });

  it('accepts a positive whole number', () => {
    expect(addSeatsSchema.parse({ seats: 25 })).toEqual({ seats: 25 });
  });

  it.each([0, -5, 1.5, undefined])('rejects %j', (seats) => {
    expect(addSeatsSchema.safeParse({ seats }).success).toBe(false);
  });
});

describe('searchEventsSchema', () => {
  it('needs no filters and starts at page 1', () => {
    expect(searchEventsSchema.parse({})).toEqual({ page: 1, sort: 'date' });
  });

  // Everything in a query string arrives as text.
  it('turns query text into numbers and dates', () => {
    const query = searchEventsSchema.parse({
      name: 'rock',
      venue: 'palace',
      category: 'concert',
      from: '2027-03-01T00:00:00.000Z',
      to: '2027-03-31T00:00:00.000Z',
      minPrice: '0',
      maxPrice: '50000',
      page: '2',
    });

    expect(query).toEqual({
      name: 'rock',
      venue: 'palace',
      category: 'concert',
      from: new Date('2027-03-01T00:00:00.000Z'),
      to: new Date('2027-03-31T00:00:00.000Z'),
      minPrice: 0,
      maxPrice: 50000,
      page: 2,
      sort: 'date',
    });
  });

  // E14.
  it.each(['date', 'price-asc', 'price-desc', 'name'])('accepts sort=%s', (sort) => {
    expect(searchEventsSchema.parse({ sort }).sort).toBe(sort);
  });

  it.each([
    { category: 'party' },
    { page: '0' },
    { minPrice: 'cheap' },
    { from: 'tomorrow' },
    { sort: 'oldest' },
    { sort: 'Name' },
    { sort: '' },
    { sort: ['name', 'date'] },
  ])('rejects %j', (query) => {
    expect(searchEventsSchema.safeParse(query).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { entryKey, filtersKey, versionKey, withJitter } from '../../../src/utils/cache/keys.js';

describe('versionKey and entryKey', () => {
  it('keeps the version of a namespace in cache:v1:ver:{namespace}', () => {
    expect(versionKey('events')).toBe('cache:v1:ver:events');
  });

  it('puts the shape version, namespace and version before the parts', () => {
    expect(entryKey('events', 7, 'one', 'abc')).toBe('cache:v1:events:7:one:abc');
  });
});

// backend/caching §5: equivalent filters share one entry.
describe('filtersKey', () => {
  it('gives null for no filters, so a search without any shares the plain list', () => {
    expect(filtersKey({})).toBeNull();
    expect(filtersKey({ name: '', venue: undefined })).toBeNull();
  });

  it('ignores empty values and the order of the filters', () => {
    const key = filtersKey({ venue: 'Hall', category: 'concert' });

    expect(filtersKey({ category: 'concert', venue: 'Hall' })).toBe(key);
    expect(filtersKey({ name: '', venue: 'Hall', category: 'concert', minPrice: undefined })).toBe(
      key,
    );
  });

  it('reads dates by their instant', () => {
    const from = '2027-03-01T13:00:00.000Z';

    expect(filtersKey({ from: new Date(from) })).toBe(
      filtersKey({ from: new Date('2027-03-01T18:30:00+05:30') }),
    );
    expect(filtersKey({ from: new Date(from) })).not.toBe(filtersKey({ to: new Date(from) }));
  });

  it('tells different values apart, including a price of 0', () => {
    const keys = [
      filtersKey({ venue: 'Hall' }),
      filtersKey({ venue: 'Hal' }),
      filtersKey({ name: 'Hall' }),
      filtersKey({ maxPrice: 0 }),
      filtersKey({ minPrice: 0 }),
      filtersKey({ maxPrice: 100 }),
    ];

    expect(new Set(keys).size).toBe(keys.length);
  });

  // Matching ignores case in Postgres, but JavaScript and Postgres don't
  // lowercase every letter the same way: two entries are safer than one
  // that could answer for the wrong text.
  it('keeps the case of search text', () => {
    expect(filtersKey({ venue: 'Hall' })).not.toBe(filtersKey({ venue: 'hall' }));
  });

  it('is 16 hex characters of SHA-256', () => {
    expect(filtersKey({ venue: 'Hall' })).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('withJitter', () => {
  it('spreads a TTL over ± 10 %, in whole seconds', () => {
    expect(withJitter(60, () => 0)).toBe(54);
    expect(withJitter(60, () => 0.5)).toBe(60);
    expect(withJitter(60, () => 0.999_999)).toBe(66);
    expect(withJitter(300, () => 0)).toBe(270);
    expect(withJitter(300, () => 0.999_999)).toBe(330);
  });

  it('never gives less than 1 second', () => {
    expect(withJitter(1, () => 0)).toBe(1);
  });
});

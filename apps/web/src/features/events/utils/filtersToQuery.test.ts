import { describe, expect, it } from 'vitest';

import { filtersToQuery } from './filtersToQuery';

// The URL holds readable values (rupees, plain days); the API wants paise and
// ISO times (03 §8). The tests run in Asia/Kolkata (UTC+5:30).
describe('filtersToQuery', () => {
  it('sends only the page when no filter is set', () => {
    expect(filtersToQuery({ page: 1 })).toEqual({ page: 1 });
  });

  it('turns rupees into paise', () => {
    expect(filtersToQuery({ minPrice: 500, maxPrice: 1000, page: 1 })).toEqual({
      minPrice: 50000,
      maxPrice: 100000,
      page: 1,
    });
  });

  it('keeps 0 rupees (free) and rounds part rupees to whole paise', () => {
    expect(filtersToQuery({ minPrice: 0, maxPrice: 499.5, page: 1 })).toEqual({
      minPrice: 0,
      maxPrice: 49950,
      page: 1,
    });
  });

  it('turns local days into the start of the first day and the end of the last', () => {
    expect(filtersToQuery({ from: '2027-03-01', to: '2027-03-08', page: 1 })).toEqual({
      from: '2027-02-28T18:30:00.000Z',
      to: '2027-03-08T18:29:59.999Z',
      page: 1,
    });
  });

  it('drops empty and blank text, and trims the rest', () => {
    expect(filtersToQuery({ name: '  ', venue: ' palace ', page: 1 })).toEqual({
      venue: 'palace',
      page: 1,
    });
  });

  it('always lists keys in the same order, so equal filters make the same cache key', () => {
    const query = filtersToQuery({
      page: 2,
      maxPrice: 1000,
      category: 'concert',
      name: 'rock',
    });

    expect(Object.keys(query)).toEqual(['name', 'category', 'maxPrice', 'page']);
  });
});

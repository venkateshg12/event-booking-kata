import { afterEach, describe, expect, it, vi } from 'vitest';

import { filtersToQuery, hasFilters } from './filtersToQuery';

// The URL holds readable values (rupees, plain days); the API wants paise and
// ISO times (data-layer §8). The tests run in Asia/Kolkata (UTC+5:30).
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

  // E14. The order of the results is not a filter.
  it('sends the sort, which is not a filter', () => {
    const query = filtersToQuery({ sort: 'price-desc', page: 1 });

    expect(query).toEqual({ sort: 'price-desc', page: 1 });
    expect(hasFilters(query)).toBe(false);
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

// X2. "Today" and "this weekend" are the viewer's local days, worked out when
// the request is made. The week used here: Wed 3 to Sun 7 March 2027.
describe('filtersToQuery: quick filters', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // The range from the start of one day to the end of another, in India.
  const wed3 = { from: '2027-03-02T18:30:00.000Z', to: '2027-03-03T18:29:59.999Z' };
  const sun7 = { from: '2027-03-06T18:30:00.000Z', to: '2027-03-07T18:29:59.999Z' };
  const weekend = { from: '2027-03-05T18:30:00.000Z', to: sun7.to };

  it('Free asks for a highest price of 0', () => {
    expect(filtersToQuery({ free: true, page: 1 })).toEqual({ maxPrice: 0, page: 1 });
  });

  it('Today is the whole of today', () => {
    vi.setSystemTime(new Date(2027, 2, 3, 15, 0));

    expect(filtersToQuery({ when: 'today', page: 1 })).toEqual({ ...wed3, page: 1 });
  });

  it("Today is the viewer's date, even while the UTC date is still the day before", () => {
    vi.setSystemTime(new Date('2027-03-02T19:00:00.000Z')); // 3 March, 00:30 in India

    expect(filtersToQuery({ when: 'today', page: 1 })).toEqual({ ...wed3, page: 1 });
  });

  it.each([
    ['on Wednesday, the coming Saturday and Sunday', new Date(2027, 2, 3, 12, 0), weekend],
    ['late on Friday, the coming Saturday and Sunday', new Date(2027, 2, 5, 23, 59), weekend],
    ['on Saturday, today and tomorrow', new Date(2027, 2, 6, 12, 0), weekend],
    ['on Sunday, today only, without Saturday', new Date(2027, 2, 7, 12, 0), sun7],
    [
      'on Monday, the weekend at the end of this week',
      new Date(2027, 2, 8, 12, 0),
      { from: '2027-03-12T18:30:00.000Z', to: '2027-03-14T18:29:59.999Z' },
    ],
    [
      'at the end of a month, days in the next one',
      new Date(2027, 2, 31, 12, 0),
      { from: '2027-04-02T18:30:00.000Z', to: '2027-04-04T18:29:59.999Z' },
    ],
  ])('This weekend is, %s', (_case, now, range) => {
    vi.setSystemTime(now);

    expect(filtersToQuery({ when: 'weekend', page: 1 })).toEqual({ ...range, page: 1 });
  });

  it("This weekend follows the viewer's date: Sunday in India while UTC says Saturday", () => {
    vi.setSystemTime(new Date('2027-03-06T19:00:00.000Z')); // 7 March, 00:30 in India

    expect(filtersToQuery({ when: 'weekend', page: 1 })).toEqual({ ...sun7, page: 1 });
  });

  it('Free and This weekend work together', () => {
    vi.setSystemTime(new Date(2027, 2, 3, 12, 0));

    expect(filtersToQuery({ free: true, when: 'weekend', page: 1 })).toEqual({
      ...weekend,
      maxPrice: 0,
      page: 1,
    });
  });
});

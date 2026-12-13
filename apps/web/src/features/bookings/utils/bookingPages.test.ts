import { describe, expect, it } from 'vitest';

import { makeBooking } from '@/test/factories/booking';

import { bookingsInPages, pagesDisagree } from './bookingPages';

const page = (ids: string[], total: number) => ({
  items: ids.map((id) => makeBooking({ id })),
  meta: { page: 1, pageSize: 10, total, totalPages: 2 },
});

describe('booking pages', () => {
  it('agree when each booking is there once and the totals match', () => {
    expect(pagesDisagree([page(['a', 'b'], 3), page(['c'], 3)])).toBe(false);
  });

  it.each([
    ['one was added', [page(['a', 'b'], 3), page(['b', 'c'], 4)]],
    ['one was removed', [page(['a', 'b'], 3), page([], 2)]],
    ['one was swapped for another', [page(['a', 'b'], 3), page(['b'], 3)]],
  ])('disagree when %s', (_case, pages) => {
    expect(pagesDisagree(pages)).toBe(true);
  });

  it('list each booking once', () => {
    const ids = bookingsInPages([page(['a', 'b'], 3), page(['b', 'c'], 4)]).map((item) => item.id);

    expect(ids).toEqual(['a', 'b', 'c']);
  });
});

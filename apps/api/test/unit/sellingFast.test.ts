import { SELLING_FAST_SHARE } from '@event-booking/shared';
import { describe, expect, it } from 'vitest';

import { isSellingFast } from '../../src/utils/events/sellingFast.js';

// E16: at least 70% of all seats sold, and some left.
describe('isSellingFast', () => {
  it('uses the one constant from the shared package', () => {
    expect(SELLING_FAST_SHARE).toBe(0.7);
  });

  it.each([
    ['exactly 70%', 30, 70, true],
    ['just under 70%', 31, 69, false],
    ['exactly 70% of 10', 3, 7, true],
    ['two of three', 1, 2, false],
    ['one seat left of many', 1, 999_999, true],
    ['exactly 70% of a million', 300_000, 700_000, true],
    ['one under 70% of a million', 300_001, 699_999, false],
    ['nothing sold', 100, 0, false],
    ['sold out', 0, 100, false],
    ['no seats at all', 0, 0, false],
  ])('%s: %i left, %i sold', (_case, available, sold, expected) => {
    expect(isSellingFast(available, sold)).toBe(expected);
  });
});

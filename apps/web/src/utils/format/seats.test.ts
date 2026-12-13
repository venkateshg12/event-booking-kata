import { describe, expect, it } from 'vitest';

import { FEW_SEATS, formatSeats } from './seats';

// docs/design.md §3: "Only n left" (in amber) when 10 or fewer.
describe('formatSeats', () => {
  it.each([
    [48, '48 seats left'],
    [11, '11 seats left'],
    [10, 'Only 10 left'],
    [6, 'Only 6 left'],
    [1, 'Only 1 left'],
    [0, 'Sold out'],
  ])('shows %i seats as "%s"', (seats, shown) => {
    expect(formatSeats(seats)).toBe(shown);
  });

  it('calls 10 or fewer seats "few"', () => {
    expect(FEW_SEATS).toBe(10);
  });
});

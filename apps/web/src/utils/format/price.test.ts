import { describe, expect, it } from 'vitest';

import { formatPrice, formatTotal } from './price';

// docs/design.md §3. The API sends prices in paise.
describe('formatPrice', () => {
  it.each([
    [50000, '₹500'],
    [125050, '₹1,250.50'],
    [150, '₹1.50'],
    [100, '₹1'],
    [1, '₹0.01'],
    [12345678, '₹1,23,456.78'],
    [0, 'Free'],
  ])('shows %i paise as %s', (paise, shown) => {
    expect(formatPrice(paise)).toBe(shown);
  });
});

describe('formatTotal', () => {
  it('shows the sum for the booking dialog', () => {
    expect(formatTotal(3, 50000)).toBe('3 × ₹500 = ₹1,500');
  });

  it('keeps paise in the total', () => {
    expect(formatTotal(2, 125050)).toBe('2 × ₹1,250.50 = ₹2,501');
  });

  it('says Free for a free event', () => {
    expect(formatTotal(4, 0)).toBe('Free');
  });
});

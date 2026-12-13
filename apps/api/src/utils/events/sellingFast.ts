import { SELLING_FAST_SHARE } from '@event-booking/shared';

// Whole numbers only, so exactly 70% is never lost to rounding.
const PERCENT = Math.round(SELLING_FAST_SHARE * 100);

/**
 * E16: at least SELLING_FAST_SHARE of all seats (available + sold, E15) are in
 * confirmed bookings, and some are left.
 */
export const isSellingFast = (available: number, sold: number) =>
  available > 0 && sold * 100 >= (available + sold) * PERCENT;

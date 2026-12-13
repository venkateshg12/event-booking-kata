import type { Page, PublicBooking } from '@event-booking/shared';

// Every booking once, in the order the pages give them.
export const bookingsInPages = (pages: Page<PublicBooking>[]) => [
  ...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values(),
];

// Pages are read one after another. If bookings were added or removed in
// between, the later page no longer starts where the earlier one ended: the
// totals differ, or one booking comes twice.
export const pagesDisagree = (pages: Page<PublicBooking>[]) =>
  pages.some((page) => page.meta.total !== pages[0]!.meta.total) ||
  bookingsInPages(pages).length !== pages.reduce((count, page) => count + page.items.length, 0);

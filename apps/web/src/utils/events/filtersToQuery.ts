import type { EventCategory, EventSort } from '@event-booking/shared';

import { whenRange, type When } from './quickFilters';

// E14. Soonest first (`date`) is the usual order, so it is never written down.
export type ChosenSort = Exclude<EventSort, 'date'>;

// What the URL holds: readable values people can share (data-layer §8).
export type EventFilters = {
  name?: string;
  venue?: string;
  category?: EventCategory;
  from?: string; // a local day, "2027-03-01"
  to?: string; // a local day
  minPrice?: number; // rupees
  maxPrice?: number; // rupees
  free?: true;
  when?: When; // worked out into dates when the request is made
  sort?: ChosenSort;
  page: number;
};

// What the API takes: ISO times and paise.
export type EventQuery = {
  name?: string;
  venue?: string;
  category?: EventCategory;
  from?: string;
  to?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: ChosenSort;
  page: number;
};

// "2027-03-01" → a Date at that local time of day.
const localDay = (day: string, end: boolean) => {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return end
    ? new Date(year, month - 1, date, 23, 59, 59, 999)
    : new Date(year, month - 1, date, 0, 0, 0, 0);
};

const toPaise = (rupees: number) => Math.round(rupees * 100);

const whenQuery = (when: When) => {
  const { from, to } = whenRange(when, new Date());
  return { from: from.toISOString(), to: to.toISOString() };
};

// Keys are added in one fixed order, so the same filters always make the
// same query key (and so the same cache entry).
export function filtersToQuery(filters: EventFilters): EventQuery {
  const name = filters.name?.trim();
  const venue = filters.venue?.trim();

  return {
    ...(name && { name }),
    ...(venue && { venue }),
    ...(filters.category && { category: filters.category }),
    ...(filters.from && { from: localDay(filters.from, false).toISOString() }),
    ...(filters.to && { to: localDay(filters.to, true).toISOString() }),
    ...(filters.when && whenQuery(filters.when)),
    ...(filters.minPrice !== undefined && { minPrice: toPaise(filters.minPrice) }),
    ...(filters.maxPrice !== undefined && { maxPrice: toPaise(filters.maxPrice) }),
    ...(filters.free && { maxPrice: 0 }),
    ...(filters.sort && { sort: filters.sort }),
    page: filters.page,
  };
}

// Any filter at all? (The page and the sort are not filters.) Decides
// /events or /events/search.
export const hasFilters = (filters: EventFilters | EventQuery) =>
  Object.keys(filters).some((key) => key !== 'page' && key !== 'sort');

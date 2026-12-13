import { EVENT_CATEGORIES, EVENT_SORTS } from '@event-booking/shared';
import { z } from 'zod';

import type { EventFilters } from './filtersToQuery';
import { REPLACED_BY, WHEN_OPTIONS } from './quickFilters';

// The most the API accepts is 2,147,483,647 paise.
const MAX_RUPEES = 21_474_836;

// The longest name or venue the search takes. The boxes stop there too.
export const MAX_TEXT = 100;

const text = z.string().trim().min(1).max(MAX_TEXT).optional().catch(undefined);

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00`).getTime()))
  .optional()
  .catch(undefined);

const price = z.coerce.number().min(0).max(MAX_RUPEES);
const rupees = price.optional().catch(undefined);

// Can a price box's text be used? An empty box counts: it removes the price.
export const isUsablePrice = (value: string) => value === '' || price.safeParse(value).success;

const schema = z.object({
  name: text,
  venue: text,
  category: z.enum(EVENT_CATEGORIES).optional().catch(undefined),
  from: day,
  to: day,
  minPrice: rupees,
  maxPrice: rupees,
  free: z
    .literal('1')
    .transform(() => true as const)
    .optional()
    .catch(undefined),
  when: z.enum(WHEN_OPTIONS).optional().catch(undefined),
  sort: z.enum(EVENT_SORTS).exclude(['date']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

// The URL is user input: any value that makes no sense is dropped on its
// own, so `?page=abc&category=opera` shows page 1 of everything.
export function parseFilters(params: URLSearchParams): EventFilters {
  const value = (key: string) => params.get(key) || undefined; // '' counts as not set

  const parsed = schema.parse({
    name: value('name'),
    venue: value('venue'),
    category: value('category'),
    from: value('from'),
    to: value('to'),
    minPrice: value('minPrice'),
    maxPrice: value('maxPrice'),
    free: value('free'),
    when: value('when'),
    sort: value('sort'),
    page: value('page'),
  });

  // In a hand-made link with both, the chip wins over the typed values.
  for (const chip of ['free', 'when'] as const) {
    if (parsed[chip]) for (const key of REPLACED_BY[chip]) delete parsed[key];
  }

  // Drop undefined keys: `{ name: undefined }` is not "no name".
  return Object.fromEntries(
    Object.entries(parsed).filter(([, v]) => v !== undefined),
  ) as EventFilters;
}

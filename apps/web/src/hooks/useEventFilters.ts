import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';

import { filtersToQuery, hasFilters, type EventFilters } from '@/utils/events/filtersToQuery';
import { parseFilters } from '@/utils/events/parseFilters';
import { REPLACED_BY } from '@/utils/events/quickFilters';

type FilterKey = Exclude<keyof EventFilters, 'page'>;
type Changes = Partial<Record<FilterKey, string | number | undefined>>;
type Options = { replace?: boolean };

// A chip and the typed values it replaces never stay together: pressing the
// chip (on or off) removes them, and typing one of them turns the chip off.
// Either way the values a hand-made link hid behind the chip go too.
function settleChips(params: URLSearchParams, changes: Changes) {
  const active = parseFilters(params);
  for (const chip of ['free', 'when'] as const) {
    const replaced = REPLACED_BY[chip];
    const typedOver = !!active[chip] && replaced.some((key) => !!changes[key]);
    if (chip in changes || typedOver) for (const key of replaced) params.delete(key);
    if (typedOver) params.delete(chip);
  }
}

// The only code that reads or writes the events filters. They live in the
// URL, so a reload or a shared link shows the same results (03 §8).
export function useEventFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const query = useMemo(() => filtersToQuery(filters), [filters]);

  // The newest URL. Two fields can finish typing in the same moment: each
  // change builds on the one before it, not on an old render's URL.
  const latest = useRef(searchParams);
  useEffect(() => {
    latest.current = searchParams;
  });

  const write = useCallback(
    (next: URLSearchParams, { replace = false }: Options = {}) => {
      if (next.toString() === latest.current.toString()) return; // nothing changed
      latest.current = next;
      setSearchParams(next, { replace, preventScrollReset: true });
    },
    [setSearchParams],
  );

  // Any filter change goes back to page 1; defaults stay out of the URL.
  const setFilters = useCallback(
    (changes: Changes, options?: Options) => {
      const next = new URLSearchParams(latest.current);
      settleChips(next, changes);
      for (const [key, value] of Object.entries(changes)) {
        const empty = value === undefined || value === '';
        if (empty) next.delete(key);
        else next.set(key, String(value));
      }
      next.delete('page');
      write(next, options);
    },
    [write],
  );

  const setPage = useCallback(
    (page: number, options?: Options) => {
      const next = new URLSearchParams(latest.current);
      if (page <= 1) next.delete('page');
      else next.set('page', String(page));
      write(next, options);
    },
    [write],
  );

  const clear = useCallback(() => write(new URLSearchParams()), [write]);

  // The query string of another page, with the same filters: for Prev / Next links.
  const pageSearch = useCallback(
    (page: number) => {
      const next = new URLSearchParams(searchParams);
      if (page <= 1) next.delete('page');
      else next.set('page', String(page));
      return next.toString();
    },
    [searchParams],
  );

  // Dates and prices: what the "More filters" button on phones counts.
  const moreCount = (['from', 'to', 'minPrice', 'maxPrice'] as const).filter(
    (key) => filters[key] !== undefined,
  ).length;

  return {
    filters,
    query,
    hasFilters: hasFilters(filters),
    moreCount,
    setFilters,
    setPage,
    clear,
    pageSearch,
  };
}

export type EventFiltersApi = ReturnType<typeof useEventFilters>;

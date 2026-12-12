import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigationType, useSearchParams } from 'react-router';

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

// Typed text waits before it reaches the URL. When filters are undone or
// removed in that time, the waiting text must go too, or it brings them back.
// These counters move when that happens; the text boxes watch them.
function useTypingResets() {
  const [all, setAll] = useState(0); // Clear filters, Back and Forward
  const [prices, setPrices] = useState(0); // the Free chip

  const { key } = useLocation();
  const navigation = useNavigationType();
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    if (navigation === 'POP') setAll((count) => count + 1);
  }

  return {
    textKey: all,
    priceKey: all + prices,
    dropAll: useCallback(() => setAll((count) => count + 1), []),
    dropPrices: useCallback(() => setPrices((count) => count + 1), []),
  };
}

// The only code that reads or writes the events filters. They live in the
// URL, so a reload or a shared link shows the same results (03 §8).
export function useEventFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const query = useMemo(() => filtersToQuery(filters), [filters]);

  const { textKey, priceKey, dropAll, dropPrices } = useTypingResets();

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
      if ('free' in changes) dropPrices();
      for (const [key, value] of Object.entries(changes)) {
        const empty = value === undefined || value === '';
        if (empty) next.delete(key);
        else next.set(key, String(value));
      }
      next.delete('page');
      write(next, options);
    },
    [write, dropPrices],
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

  const clear = useCallback(() => {
    dropAll();
    write(new URLSearchParams());
  }, [write, dropAll]);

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
    textKey,
    priceKey,
    setFilters,
    setPage,
    clear,
    pageSearch,
  };
}

export type EventFiltersApi = ReturnType<typeof useEventFilters>;

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigation, useNavigationType, useSearchParams } from 'react-router';

import {
  filtersToQuery,
  hasFilters,
  type EventFilters,
  type EventQuery,
} from '@/utils/events/filtersToQuery';
import { isUsablePrice, parseFilters } from '@/utils/events/parseFilters';
import { REPLACED_BY } from '@/utils/events/quickFilters';
import { isSameList, SAME_LIST } from '@/utils/navigation/sameList';
import { useRerenderOnNewDay } from './useRerenderOnNewDay';

type FilterKey = Exclude<keyof EventFilters, 'page'>; // the sort is set the same way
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

// A price the API can't take changes nothing: the price in use stays, the
// Free chip stays, and the page is not reset. The box then shows that again.
function hasUnusablePrice({ minPrice, maxPrice }: Changes) {
  return [minPrice, maxPrice].some((value) => value !== undefined && !isUsablePrice(String(value)));
}

// Typed text waits before it reaches the URL. It is thrown away when the user
// goes anywhere else in that time, or it would undo the move: any navigation
// not marked SAME_LIST, and Back and Forward. The counters move when that
// happens; the text boxes watch them.
function useTypingResets() {
  const [all, setAll] = useState(0);
  const [prices, setPrices] = useState(0); // the Free chip

  const here = useLocation();
  const action = useNavigationType();
  // Where we are going, while that page is still loading.
  const next = useNavigation().location;

  const [seen, setSeen] = useState({ here: here.key, next: next?.key });
  if (seen.here !== here.key || seen.next !== next?.key) {
    setSeen({ here: here.key, next: next?.key });
    const arrived = seen.here !== here.key && (action === 'POP' || !isSameList(here.state));
    const leaving = !!next && (next.pathname !== here.pathname || !isSameList(next.state));
    if (arrived || leaving) setAll((count) => count + 1);
  }

  return {
    textKey: all,
    priceKey: all + prices,
    dropPrices: useCallback(() => setPrices((count) => count + 1), []),
  };
}

// The only code that reads or writes the events filters. They live in the
// URL, so a reload or a shared link shows the same results (data-layer §8).
export function useEventFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  // Today and This weekend are turned into dates on every render, and a new day
  // brings a render. The query object changes only when what it asks for does.
  useRerenderOnNewDay(!!filters.when);
  const asked = JSON.stringify(filtersToQuery(filters));
  const query = useMemo(() => JSON.parse(asked) as EventQuery, [asked]);

  const { textKey, priceKey, dropPrices } = useTypingResets();

  // The newest URL. Two fields can finish typing in the same moment: each
  // change builds on the one before it, not on an old render's URL.
  const latest = useRef(searchParams);
  useEffect(() => {
    latest.current = searchParams;
  });

  const write = useCallback(
    (next: URLSearchParams, { replace = false, state }: Options & { state?: unknown } = {}) => {
      if (next.toString() === latest.current.toString()) return; // nothing changed
      latest.current = next;
      setSearchParams(next, { replace, state, preventScrollReset: true });
    },
    [setSearchParams],
  );

  // Any filter change goes back to page 1; defaults stay out of the URL.
  // False when the change was refused (a price that can't be used), so a
  // text box can go back to the value in use.
  const setFilters = useCallback(
    (changes: Changes, options?: Options): boolean => {
      if (hasUnusablePrice(changes)) return false;
      const next = new URLSearchParams(latest.current);
      settleChips(next, changes);
      if ('free' in changes) dropPrices();
      for (const [key, value] of Object.entries(changes)) {
        const empty = value === undefined || value === '';
        if (empty) next.delete(key);
        else next.set(key, String(value));
      }
      next.delete('page');
      write(next, { ...options, state: SAME_LIST });
      return true;
    },
    [write, dropPrices],
  );

  const setPage = useCallback(
    (page: number, options?: Options) => {
      const next = new URLSearchParams(latest.current);
      if (page <= 1) next.delete('page');
      else next.set('page', String(page));
      write(next, { ...options, state: SAME_LIST });
    },
    [write],
  );

  // Not SAME_LIST: clearing removes filters, so typed text goes with them.
  // The sort and the admin's Upcoming / Past tab are not filters, so they stay.
  const clear = useCallback(() => {
    const { sort } = parseFilters(latest.current);
    const tab = latest.current.get('tab');
    write(new URLSearchParams({ ...(sort && { sort }), ...(tab && { tab }) }));
  }, [write]);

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

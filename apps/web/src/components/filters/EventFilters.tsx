import { ChevronDown, Search } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { DateInput } from '@/components/common/DateInput';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import type { EventFiltersApi } from '@/hooks/useEventFilters';
import { CategoryChips } from './CategoryChips';
import { QuickFilters } from './QuickFilters';
import { SortSelect } from './SortSelect';
import { DebouncedInput } from '@/components/common/DebouncedInput';
import { MAX_TEXT } from '@/utils/events/parseFilters';

const Field = ({ label, children }: { label: string; children: (id: string) => ReactNode }) => {
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children(id)}
    </div>
  );
};

// Name, venue, category, quick filters, dates, prices (DESIGN §5.6) and the sort. Everything is
// read from and written to the URL through `api`. Typed text waits 300 ms; chips
// apply at once, and dates as soon as they are whole. On phones dates, prices and sort fold away.
export function EventFilters({ api, past }: { api: EventFiltersApi; past?: boolean }) {
  const { filters, hasFilters, moreCount, textKey, priceKey, setFilters, clear } = api;
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();

  const price = (key: 'minPrice' | 'maxPrice', label: string) => (
    <DebouncedInput
      type="number"
      inputMode="decimal"
      min={0}
      aria-label={label}
      placeholder={key === 'minPrice' ? 'Min' : 'Max'}
      className="w-24"
      resetKey={priceKey}
      value={filters[key] === undefined ? '' : String(filters[key])}
      onCommit={(value) => setFilters({ [key]: value })}
    />
  );

  return (
    <section aria-label="Filters" className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-zinc-400"
            aria-hidden
          />
          <DebouncedInput
            type="search"
            aria-label="Search by name"
            placeholder="Search by name"
            className="pl-8"
            maxLength={MAX_TEXT}
            resetKey={textKey}
            value={filters.name ?? ''}
            onCommit={(name) => setFilters({ name }, { replace: true })}
          />
        </div>
        <DebouncedInput
          type="search"
          aria-label="Venue"
          placeholder="Venue"
          maxLength={MAX_TEXT}
          resetKey={textKey}
          value={filters.venue ?? ''}
          onCommit={(venue) => setFilters({ venue }, { replace: true })}
        />
      </div>

      <CategoryChips value={filters.category} onChange={(category) => setFilters({ category })} />

      <QuickFilters free={filters.free} when={filters.when} onChange={setFilters} />

      <Button
        variant="outline"
        className="w-fit md:hidden"
        aria-expanded={moreOpen}
        aria-controls={moreId}
        onClick={() => setMoreOpen((open) => !open)}
      >
        More filters{moreCount > 0 && ` · ${moreCount}`}
        <ChevronDown className={cn(moreOpen && 'rotate-180')} aria-hidden />
      </Button>

      <div
        id={moreId}
        className={cn('flex-wrap items-end gap-4', moreOpen ? 'flex' : 'hidden', 'md:flex')}
      >
        <Field label="From">
          {(id) => (
            <DateInput
              id={id}
              className="w-40"
              resetKey={textKey}
              value={filters.from ?? ''}
              onCommit={(from, options) => setFilters({ from }, options)}
            />
          )}
        </Field>
        <Field label="To">
          {(id) => (
            <DateInput
              id={id}
              className="w-40"
              resetKey={textKey}
              value={filters.to ?? ''}
              onCommit={(to, options) => setFilters({ to }, options)}
            />
          )}
        </Field>
        <div role="group" aria-label="Price in rupees" className="flex items-end gap-2">
          <span className="pb-1.5 text-sm text-muted-foreground">₹</span>
          {price('minPrice', 'Min price')}
          <span className="pb-1.5 text-sm text-muted-foreground">–</span>
          {price('maxPrice', 'Max price')}
        </div>
        <Field label="Sort by">
          {(id) => (
            <SortSelect
              id={id}
              past={past}
              value={filters.sort}
              onChange={(sort) => setFilters({ sort })}
            />
          )}
        </Field>
      </div>

      {hasFilters && (
        <Button variant="ghost" className="w-fit" onClick={clear}>
          Clear filters
        </Button>
      )}
    </section>
  );
}

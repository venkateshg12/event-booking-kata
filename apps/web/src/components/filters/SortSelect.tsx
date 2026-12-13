import type { EventSort } from '@event-booking/shared';

import type { ChosenSort } from '@/utils/events/filtersToQuery';

const OPTIONS: Array<[EventSort, string]> = [
  ['date', 'Soonest'],
  ['price-asc', 'Price ↑'],
  ['price-desc', 'Price ↓'],
  ['name', 'Name'],
];

type Props = {
  id: string;
  value?: ChosenSort; // nothing means soonest first
  onChange: (sort: ChosenSort | undefined) => void;
  past?: boolean; // past events run latest first (E18)
};

// The browser's own list (E14): it works with the keyboard and on phones, and
// adds nothing to the first load. Styled like the other boxes.
export function SortSelect({ id, value, onChange, past = false }: Props) {
  return (
    <select
      id={id}
      className="h-8 w-36 rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
      value={value ?? 'date'}
      onChange={(event) => {
        const next = event.target.value as EventSort;
        onChange(next === 'date' ? undefined : next);
      }}
    >
      {OPTIONS.map(([sort, label]) => (
        <option key={sort} value={sort}>
          {past && sort === 'date' ? 'Latest' : label}
        </option>
      ))}
    </select>
  );
}

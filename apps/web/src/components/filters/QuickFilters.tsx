import { Button } from '@/components/ui/button';

import type { EventFilters } from '@/utils/events/filtersToQuery';
import type { When } from '@/utils/events/quickFilters';

type Changes = { free?: 1; when?: When };
type Props = Pick<EventFilters, 'free' | 'when'> & { onChange: (changes: Changes) => void };

// Free, Today, This weekend. Toggle buttons: pressing one again turns it off.
export function QuickFilters({ free, when, onChange }: Props) {
  const day = (value: When, label: string) => ({
    label,
    pressed: when === value,
    change: { when: when === value ? undefined : value },
  });
  const chips: { label: string; pressed: boolean; change: Changes }[] = [
    { label: 'Free', pressed: !!free, change: { free: free ? undefined : 1 } },
    day('today', 'Today'),
    day('weekend', 'This weekend'),
  ];

  return (
    <div role="group" aria-label="Quick filters" className="flex flex-wrap gap-2">
      {chips.map(({ label, pressed, change }) => (
        <Button
          key={label}
          variant={pressed ? 'default' : 'outline'}
          size="sm"
          className="rounded-full"
          aria-pressed={pressed}
          onClick={() => onChange(change)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

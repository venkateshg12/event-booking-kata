import { EVENT_CATEGORIES, type EventCategory } from '@event-booking/shared';

import { Button } from '@/components/ui/button';

import { categoryLabel } from '@/utils/events/categories';

type Props = { value?: EventCategory; onChange: (category?: EventCategory) => void };

// All, then one chip per category. Toggle buttons: aria-pressed says which.
export function CategoryChips({ value, onChange }: Props) {
  const chips: { key: string; label: string; category?: EventCategory }[] = [
    { key: 'all', label: 'All' },
    ...EVENT_CATEGORIES.map((category) => ({
      key: category,
      label: categoryLabel(category),
      category,
    })),
  ];

  return (
    <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
      {chips.map(({ key, label, category }) => {
        const pressed = category === value;
        return (
          <Button
            key={key}
            variant={pressed ? 'default' : 'outline'}
            size="sm"
            className="rounded-full"
            aria-pressed={pressed}
            onClick={() => onChange(category)}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}

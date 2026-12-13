import { MAX_DESCRIPTION } from '@event-booking/shared';
import { useId, type ComponentProps } from 'react';

import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type Props = ComponentProps<'textarea'> & { length: number; error?: string };

// The description and how much of it is used (E17). Nothing is cut off as it is
// typed or pasted: the counter turns red, and the form says what is wrong.
export function DescriptionField({ length, error, ...textarea }: Props) {
  const id = useId();
  const countId = `${id}-count`;
  const errorId = `${id}-error`;

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>Description</Label>
      <Textarea
        id={id}
        rows={4}
        className="max-h-60 field-sizing-content"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${countId} ${errorId}` : countId}
        {...textarea}
      />
      <div className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span>Optional. Plain text.</span>
        <span
          id={countId}
          className={cn(
            'tabular-nums',
            length > MAX_DESCRIPTION && 'text-red-600 dark:text-red-400',
          )}
        >
          {length}/{MAX_DESCRIPTION}
        </span>
      </div>
      {error && (
        <p id={errorId} className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

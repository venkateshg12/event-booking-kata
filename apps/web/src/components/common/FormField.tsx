import { useId, type ComponentProps, type ReactNode } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Props = ComponentProps<'input'> & {
  label: string;
  error?: string;
  hint?: string;
  labelAside?: ReactNode; // e.g. "Forgot password?" on the right of the label
  // Replaces the plain input, e.g. a password input with a show button.
  renderInput?: (props: ComponentProps<'input'>) => ReactNode;
};

// A label, the input, an optional hint and the error, linked for screen
// readers: the hint and error are the input's description (DESIGN §5.1).
export function FormField({ label, error, hint, labelAside, renderInput, id, ...input }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  const inputProps: ComponentProps<'input'> = {
    ...input,
    id: inputId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
  };

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={inputId}>{label}</Label>
        {labelAside}
      </div>
      {renderInput ? renderInput(inputProps) : <Input {...inputProps} />}
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

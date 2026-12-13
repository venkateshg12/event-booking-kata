import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';

type Props = { pending: boolean; label: string; pendingLabel: string };

// The form's main button: says what it is doing while the request runs.
export function SubmitButton({ pending, label, pendingLabel }: Props) {
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {pending ? pendingLabel : label}
    </Button>
  );
}

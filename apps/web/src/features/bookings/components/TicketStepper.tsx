import { MAX_TICKETS } from '@event-booking/shared';
import { Minus, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';

type Props = { count: number; seats: number; onChange: (count: number) => void };

// How many tickets: from 1 to the smaller of 7 and the seats left (B1). At
// the limit, "+" is off and the line under it says why.
export function TicketStepper({ count, seats, onChange }: Props) {
  const max = Math.min(MAX_TICKETS, seats);
  const hint =
    seats < MAX_TICKETS
      ? `Only ${seats} ${seats === 1 ? 'seat' : 'seats'} left`
      : `Up to ${MAX_TICKETS} per booking`;

  return (
    <div className="grid gap-2">
      <div role="group" aria-label="Tickets" className="flex items-center gap-4">
        <span className="mr-auto text-sm font-medium text-foreground">Tickets</span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Fewer tickets"
          disabled={count <= 1}
          onClick={() => onChange(count - 1)}
        >
          <Minus aria-hidden />
        </Button>
        <span aria-live="polite" className="w-6 text-center text-xl font-semibold tabular-nums">
          {count}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="More tickets"
          disabled={count >= max}
          onClick={() => onChange(count + 1)}
        >
          <Plus aria-hidden />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

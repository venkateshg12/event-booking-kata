import type { PublicEvent } from '@event-booking/shared';
import { MoreHorizontal } from 'lucide-react';
import { useId } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export type EventActions = {
  onEdit: (event: PublicEvent) => void;
  onAddSeats: (event: PublicEvent) => void;
  onDelete: (event: PublicEvent) => void;
};

type Props = { event: PublicEvent; actions: EventActions };

// The menu's items. They are mounted each time it opens, so "started" is judged
// then: a page left open doesn't offer changes to an event that has begun (E7).
function Items({ event, actions }: Props) {
  const reasonId = useId();
  const started = new Date(event.startsAt) <= new Date();
  const off = { disabled: started, 'aria-describedby': started ? reasonId : undefined };

  return (
    <>
      {started && (
        <>
          <DropdownMenuLabel id={reasonId} className="font-normal text-muted-foreground">
            This event has started
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem {...off} onSelect={() => actions.onEdit(event)}>
        Edit
      </DropdownMenuItem>
      <DropdownMenuItem {...off} onSelect={() => actions.onAddSeats(event)}>
        Add seats
      </DropdownMenuItem>
      <DropdownMenuItem {...off} variant="destructive" onSelect={() => actions.onDelete(event)}>
        Delete
      </DropdownMenuItem>
    </>
  );
}

// The ⋯ menu of a row or a card: Edit, Add seats, Delete (in red).
export function EventActionsMenu({ event, actions }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${event.name}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <Items event={event} actions={actions} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

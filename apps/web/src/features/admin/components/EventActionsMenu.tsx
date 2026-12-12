import type { PublicEvent } from '@event-booking/shared';
import { MoreHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export type EventActions = {
  onEdit: (event: PublicEvent) => void;
  onAddSeats: (event: PublicEvent) => void;
  onDelete: (event: PublicEvent) => void;
};

// The ⋯ menu of a row or a card: Edit, Add seats, Delete (in red).
export function EventActionsMenu({
  event,
  actions,
}: {
  event: PublicEvent;
  actions: EventActions;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${event.name}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => actions.onEdit(event)}>Edit</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onAddSeats(event)}>Add seats</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(event)}>
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

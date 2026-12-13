import type { AdminEvent } from '@event-booking/shared';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { categoryLabel } from '@/utils/events/categories';
import { formatShortDateTime } from '@/utils/format/date';
import { formatPrice } from '@/utils/format/price';

import { EventActionsMenu, type EventActions } from './EventActionsMenu';
import { SeatsCount } from './SeatsCount';

// The table from the md width up; phones get EventRowCard instead.
export function EventTable({ events, actions }: { events: AdminEvent[]; actions: EventActions }) {
  return (
    <div className="hidden rounded-2xl border bg-card md:block">
      <Table aria-label="Events">
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Starts</TableHead>
            <TableHead>Price</TableHead>
            <TableHead>Seats</TableHead>
            <TableHead>Sold</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <TableRow key={event.id}>
              <TableCell className="font-mono text-xs">{event.code}</TableCell>
              <TableCell className="font-medium">{event.name}</TableCell>
              <TableCell>{categoryLabel(event.category)}</TableCell>
              <TableCell className="whitespace-nowrap">
                {formatShortDateTime(event.startsAt)}
              </TableCell>
              <TableCell>{formatPrice(event.price)}</TableCell>
              <TableCell>
                <SeatsCount seats={event.seatsAvailable} />
              </TableCell>
              <TableCell className="tabular-nums">{event.ticketsSold}</TableCell>
              <TableCell className="text-right">
                <EventActionsMenu event={event} actions={actions} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

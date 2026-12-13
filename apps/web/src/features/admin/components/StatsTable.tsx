import type { AdminEvent } from '@event-booking/shared';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatShortDateTime } from '@/utils/format/date';
import { formatRupees } from '@/utils/format/price';

import { FillBar } from './FillBar';

// Rounded down, from whole numbers: 199 of 200 is not "100%".
const percentFull = ({ ticketsSold, totalSeats }: AdminEvent) =>
  totalSeats === 0 ? 0 : Math.floor((ticketsSold * 100) / totalSeats);

// One row per upcoming event. On a phone it scrolls sideways, so the box that
// scrolls can be reached with the keyboard.
export function StatsTable({ events }: { events: AdminEvent[] }) {
  return (
    // min-w-0: a grid item is otherwise as wide as its widest row.
    <div className="min-w-0 rounded-2xl border bg-card">
      <Table
        aria-label="Stats by event"
        containerProps={{
          role: 'region',
          'aria-label': 'Stats by event, scrollable',
          tabIndex: 0,
        }}
      >
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead>Starts</TableHead>
            <TableHead>Sold / Total</TableHead>
            <TableHead>Fill</TableHead>
            <TableHead>Revenue</TableHead>
            <TableHead>Bookings</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <TableRow key={event.id}>
              <TableCell className="font-medium">{event.name}</TableCell>
              <TableCell className="whitespace-nowrap">
                {formatShortDateTime(event.startsAt)}
              </TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">
                {event.ticketsSold} / {event.totalSeats}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <FillBar percent={percentFull(event)} label={`${event.name} fill`} />
                  <span className="tabular-nums">{percentFull(event)}%</span>
                </div>
              </TableCell>
              <TableCell className="tabular-nums">{formatRupees(event.revenue)}</TableCell>
              <TableCell className="tabular-nums">{event.confirmedBookings}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

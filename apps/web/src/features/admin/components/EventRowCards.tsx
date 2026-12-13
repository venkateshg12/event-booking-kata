import type { AdminEvent } from '@event-booking/shared';

import { categoryLabel } from '@/utils/events/categories';
import { formatShortDateTime } from '@/utils/format/date';
import { formatPrice } from '@/utils/format/price';

import { EventActionsMenu, type EventActions } from './EventActionsMenu';
import { SeatsCount } from './SeatsCount';

// Below the md width the table becomes one compact card per event, with the same menu.
export function EventRowCards({
  events,
  actions,
}: {
  events: AdminEvent[];
  actions: EventActions;
}) {
  return (
    <ul aria-label="Events as cards" className="grid gap-3 md:hidden">
      {events.map((event) => (
        <li key={event.id} className="grid gap-2 rounded-2xl border bg-card p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="grid gap-0.5">
              <h3 className="font-semibold text-foreground">{event.name}</h3>
              <span className="font-mono text-xs text-muted-foreground">{event.code}</span>
            </div>
            <EventActionsMenu event={event} actions={actions} />
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Category</dt>
            <dd>{categoryLabel(event.category)}</dd>
            <dt className="text-muted-foreground">Starts</dt>
            <dd>{formatShortDateTime(event.startsAt)}</dd>
            <dt className="text-muted-foreground">Price</dt>
            <dd>{formatPrice(event.price)}</dd>
            <dt className="text-muted-foreground">Seats</dt>
            <dd>
              <SeatsCount seats={event.seatsAvailable} />
            </dd>
            <dt className="text-muted-foreground">Sold</dt>
            <dd className="tabular-nums">{event.ticketsSold}</dd>
          </dl>
        </li>
      ))}
    </ul>
  );
}

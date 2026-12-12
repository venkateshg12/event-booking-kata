import type { PublicEvent } from '@event-booking/shared';

import { EventCard } from './EventCard';

// 1 column on phones, 2 on tablets, 3 on desktops.
export function EventGrid({ events, now }: { events: PublicEvent[]; now: Date }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((event) => (
        <EventCard key={event.id} event={event} now={now} />
      ))}
    </div>
  );
}

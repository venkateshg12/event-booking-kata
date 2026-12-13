import type { PublicEvent } from '@event-booking/shared';

import { paths } from '@/app/router/paths';
import { AddToCalendar } from '@/components/common/AddToCalendar';
import { useClockAtStarts } from '@/hooks/useClockAtStarts';
import { eventLink } from '@/utils/navigation/eventLink';

import { seatState } from '../utils/seatState';
import { ShareButton } from './ShareButton';

// X3: Share, and Add to calendar until the event starts. A sold-out event
// keeps it: it may be one the visitor has booked.
export function EventActions({ event }: { event: PublicEvent }) {
  const now = useClockAtStarts([event.startsAt]);
  const started = seatState(event, now) === 'started';

  return (
    <div className="flex flex-wrap gap-2">
      <ShareButton eventId={event.id} name={event.name} />
      {!started && <AddToCalendar event={event} url={eventLink(paths.event(event.id))} />}
    </div>
  );
}

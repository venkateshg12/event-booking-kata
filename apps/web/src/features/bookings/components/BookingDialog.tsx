import { MAX_TICKETS, type PublicEvent } from '@event-booking/shared';
import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';
import { formatFullDate } from '@/utils/format/date';
import { formatPrice } from '@/utils/format/price';
import { formatSeats } from '@/utils/format/seats';

import { useBookTickets } from '../hooks/useBookTickets';
import { PriceSummary } from './PriceSummary';
import { TicketStepper } from './TicketStepper';

type Props = {
  event: PublicEvent; // the latest copy the caller has
  // Set when the event can't be booked any more (it sold out or started
  // while the dialog was open): the dialog says so instead of the stepper.
  closedReason?: 'soldOut' | 'started';
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const plural = (count: number) => `${count} ticket${count === 1 ? '' : 's'}`;

// 128 random bits as hex. getRandomValues works on plain http too, where
// crypto.randomUUID does not exist.
const newIdempotencyKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

// Choose how many tickets and book them (DESIGN §5.7). The result popup is
// kept here, outside the dialog, so it survives the dialog closing and the
// card or page behind it changing (a sold-out card has no Book button).
export function BookingDialog({ event, closedReason, open, onOpenChange }: Props) {
  const navigate = useNavigate();
  const { show, popup } = usePopup();
  const { mutate, isPending } = useBookTickets();
  const [count, setCount] = useState(1);
  // Set from the click until the reply: isPending turns the button off only
  // after React draws again, and a fast double click lands before that.
  const sending = useRef(false);
  // The key of the last try that did not succeed, and what it asked for. A
  // retry of the same request sends it again, so if the first one did book
  // (the reply was lost), the server returns that booking instead of a second.
  // The dialog stays mounted while closed, so the key survives reopening it.
  const [unfinished, setUnfinished] = useState<{ key: string; tickets: number }>();

  // The seats may have shrunk since the last click on "+".
  const tickets = Math.max(1, Math.min(count, MAX_TICKETS, event.seatsAvailable));

  const book = () => {
    if (sending.current) return;
    sending.current = true;
    const key = unfinished?.tickets === tickets ? unfinished.key : newIdempotencyKey();
    setUnfinished({ key, tickets });

    mutate(
      { eventId: event.id, tickets, idempotencyKey: key },
      {
        onSettled: () => {
          sending.current = false;
        },
        onSuccess: (booking) => {
          setUnfinished(undefined); // the next booking is a new one
          onOpenChange(false);
          setCount(1);
          show({
            type: 'success',
            title: 'Booking confirmed',
            message: `${plural(booking.tickets)} for ${event.name} · ${formatPrice(booking.totalPrice)}`,
            note: "We've emailed you the details.",
            actionLabel: 'View my bookings',
            onAction: () => void navigate(paths.bookings),
          });
        },
        onError: (error) => {
          onOpenChange(false);
          show({ type: 'error', title: 'Could not book', message: toApiError(error).message });
        },
      },
    );
  };

  return (
    <>
      <Dialog
        open={open}
        // Closing is refused while the request is on its way.
        onOpenChange={(next) => (next || !isPending) && onOpenChange(next)}
      >
        <DialogContent showCloseButton={!isPending}>
          <DialogHeader>
            <DialogTitle>{event.name}</DialogTitle>
            <DialogDescription>
              <span className="block">{formatFullDate(event.startsAt)}</span>
              <span className="block">
                {event.venue} · {formatSeats(event.seatsAvailable)}
              </span>
            </DialogDescription>
          </DialogHeader>

          {closedReason ? (
            <p
              role="status"
              className="rounded-lg bg-muted p-3 text-sm text-zinc-700 dark:text-zinc-300"
            >
              {closedReason === 'soldOut' ? 'This event is sold out' : 'This event has started'}
            </p>
          ) : (
            <>
              <TicketStepper count={tickets} seats={event.seatsAvailable} onChange={setCount} />
              <PriceSummary tickets={tickets} price={event.price} />
              <Button size="lg" className="w-full" disabled={isPending} onClick={book}>
                {isPending && <Loader2 className="animate-spin" aria-hidden />}
                {isPending
                  ? 'Booking…'
                  : event.price === 0
                    ? 'Book for free'
                    : `Book ${plural(tickets)}`}
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
      <AlertPopup {...popup} />
    </>
  );
}

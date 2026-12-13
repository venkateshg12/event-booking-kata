import type { PublicEvent } from '@event-booking/shared';
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { paths } from '@/app/router/paths';
import { Button } from '@/components/ui/button';
import { useCurrentUser, useSessionStatus } from '@/features/auth';
import { BookingDialog } from '@/features/bookings';
import { useClockAtStarts } from '@/hooks/useClockAtStarts';

import { useEvent } from '../hooks/useEvent';
import { closedReason as closedReasonOf, seatState, type ClosedReason } from '../utils/seatState';

const reasonText: Record<ClosedReason, string> = { soldOut: 'Sold out', started: 'Started' };

type Props = {
  event: PublicEvent;
  // Set when it can't be booked: the button stays, turned off, and says why.
  closedReason?: ClosedReason;
  // On the event page: open the dialog when the URL says `?book=1`
  // (after logging in, or from a link), then take it out of the URL.
  openFromUrl?: boolean;
};

// The Book button and the booking dialog behind it. When the event can't be
// booked, the button is turned off and shows the reason instead of "Book", so
// it stays where people look for it. The dialog is always mounted, so the
// "Booking confirmed" popup is not lost when the last seats sell out.
export function BookAction({ event, closedReason, openFromUrl = false }: Props) {
  const canBook = !closedReason;
  const navigate = useNavigate();
  const user = useCurrentUser();
  const sessionLoading = useSessionStatus() === 'loading';
  const [searchParams, setSearchParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const [openedFromUrl, setOpenedFromUrl] = useState(false);

  // Opening the dialog reloads the event, so the limit uses the latest seats.
  const { data, refetch } = useEvent(event.id, { enabled: open });
  useEffect(() => {
    if (open) void refetch({ cancelRefetch: false }); // StrictMode runs this twice: one request
  }, [open, refetch]);
  const latest = data ?? event;
  // Only an open dialog watches the clock: the button's reason comes from the caller.
  const now = useClockAtStarts(open ? [latest.startsAt] : []);
  const state = seatState(latest, now);

  // `?book=1` opens the dialog once: only for a logged-in user (a guest has
  // to log in first), only when the event can still be booked, and only
  // after the session is known. (Adjusting state while rendering, so there
  // is no frame with the dialog closed.)
  const asked = openFromUrl && searchParams.get('book') === '1';
  if (asked && !openedFromUrl && !sessionLoading && user && canBook) {
    setOpenedFromUrl(true);
    setOpen(true);
  }
  useEffect(() => {
    if (!openedFromUrl || !searchParams.has('book')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('book');
    setSearchParams(next, { replace: true, preventScrollReset: true }); // Back must not reopen it
  }, [openedFromUrl, searchParams, setSearchParams]);

  const book = () => {
    if (user) setOpen(true);
    else void navigate(paths.login({ redirect: paths.eventBooking(event.id) }));
  };

  return (
    <>
      {closedReason ? (
        <Button
          size="lg"
          variant="secondary"
          className="relative z-10"
          // The visible reason is part of the name (WCAG label in name).
          aria-label={`Book ${event.name}, ${reasonText[closedReason]}`}
          disabled
        >
          {reasonText[closedReason]}
        </Button>
      ) : (
        <Button
          size="lg"
          className="relative z-10"
          aria-label={`Book ${event.name}`}
          disabled={sessionLoading} // a click must not send a logged-in user to login
          onClick={book}
        >
          {sessionLoading && <Loader2 className="animate-spin" aria-hidden />}
          Book
        </Button>
      )}
      <BookingDialog
        event={latest}
        closedReason={closedReasonOf(state)}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

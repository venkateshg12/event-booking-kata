import type { PublicEvent } from '@event-booking/shared';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { paths } from '@/app/router/paths';
import { Button } from '@/components/ui/button';
import { useCurrentUser, useSessionStatus } from '@/features/auth';
import { BookingDialog } from '@/features/bookings';

import { useEvent } from '../hooks/useEvent';
import { seatState } from '../utils/seatState';

type Props = {
  event: PublicEvent;
  canBook: boolean; // false: sold out or started, so no Book button
  // On the event page: open the dialog when the URL says `?book=1`
  // (after logging in, or from a link), then take it out of the URL.
  openFromUrl?: boolean;
};

// The Book button and the booking dialog behind it. Always mounted, even when
// there is no button, so the "Booking confirmed" popup is not lost when the
// last seats sell out and the card stops offering Book.
export function BookAction({ event, canBook, openFromUrl = false }: Props) {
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
  const state = useMemo(() => seatState(latest, new Date()), [latest]);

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
      {canBook && (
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
        closedReason={state === 'soldOut' || state === 'started' ? state : undefined}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

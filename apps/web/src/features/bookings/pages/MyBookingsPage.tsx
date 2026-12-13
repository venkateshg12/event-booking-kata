import type { BookingTab, PublicBooking } from '@event-booking/shared';
import { CalendarX, Ticket } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { QueryState } from '@/components/common/QueryState';
import { Button } from '@/components/ui/button';
import { useClockAtStarts } from '@/hooks/useClockAtStarts';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';
import { formatPrice } from '@/utils/format/price';

import { BookingCard } from '../components/BookingCard';
import { BookingListSkeleton } from '../components/BookingListSkeleton';
import { BookingTabs } from '../components/BookingTabs';
import { LoadMore } from '../components/LoadMore';
import { useBookingTab } from '../hooks/useBookingTab';
import { useCancelBooking } from '../hooks/useCancelBooking';
import { useMyBookings } from '../hooks/useMyBookings';

const emptyTitles: Record<BookingTab, string> = {
  all: 'No bookings yet',
  upcoming: 'No upcoming bookings',
  past: 'No past bookings',
  cancelled: 'No cancelled bookings',
};

// DESIGN §5.8: the user's bookings in four tabs that live in the URL.
export function MyBookingsPage() {
  const { tab, setTab } = useBookingTab();
  const bookings = useMyBookings(tab);
  const { mutate, isPending, variables } = useCancelBooking();
  // The popups live here, not on a card: a reload may remove the card (a
  // booking cancelled elsewhere leaves Upcoming) while its popup is open.
  const { show, popup } = usePopup();

  // For Confirmed / Ended and the Cancel button; moves on when an event starts.
  const now = useClockAtStarts(bookings.items?.map((booking) => booking.event.startsAt) ?? []);

  const cancel = (booking: PublicBooking) =>
    mutate(booking.id, {
      onSuccess: () =>
        toast.success('Booking cancelled', { description: "We've emailed you a confirmation." }),
      onError: (error) =>
        show({ type: 'error', title: 'Could not cancel', message: toApiError(error).message }),
    });

  const askToCancel = (booking: PublicBooking) =>
    show({
      type: 'warning',
      title: 'Cancel this booking?',
      message: `${booking.event.name} · ${booking.tickets} ticket${booking.tickets === 1 ? '' : 's'} · ${formatPrice(booking.totalPrice)}. The seats go back on sale and this cannot be undone.`,
      actionLabel: 'Yes, cancel it',
      onAction: () => cancel(booking),
    });

  return (
    <div className="grid gap-6">
      <PageHeader title="My bookings" description="Your tickets, past and upcoming." />
      <BookingTabs value={tab} onChange={setTab} />

      <section aria-label="Bookings for this tab">
        <QueryState
          query={bookings.state}
          isEmpty={(items) => items.length === 0 && !bookings.hasMore}
          loading={<BookingListSkeleton />}
          errorTitle="Couldn't load your bookings"
          empty={
            <EmptyState
              icon={tab === 'all' ? Ticket : CalendarX}
              title={emptyTitles[tab]}
              action={
                tab === 'all' ? (
                  <Button asChild>
                    <Link to={paths.events}>Browse events</Link>
                  </Button>
                ) : undefined
              }
            />
          }
        >
          {(items) => (
            <div className="grid gap-4">
              <ul aria-label="Bookings" className="grid gap-4">
                {items.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    now={now}
                    cancelling={isPending && variables === booking.id}
                    onCancel={askToCancel}
                  />
                ))}
              </ul>
              {bookings.paged && (
                <LoadMore
                  shown={items.length}
                  total={bookings.total}
                  hasMore={bookings.hasMore}
                  loading={bookings.loadingMore}
                  busy={bookings.busy}
                  error={bookings.loadMoreError}
                  onLoadMore={() => void bookings.loadMore()}
                />
              )}
            </div>
          )}
        </QueryState>
      </section>
      <AlertPopup {...popup} />
    </div>
  );
}

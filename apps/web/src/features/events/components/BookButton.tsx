import { Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router';

import { paths } from '@/app/router/paths';
import { Button } from '@/components/ui/button';
import { useCurrentUser, useSessionStatus } from '@/features/auth';

// "Book" on a card. A guest goes to log in and comes back to the event with
// the booking opening (02 §5). Until the dialog exists (W5), a user goes to
// the same event link, which will open it.
export function BookButton({ eventId, eventName }: { eventId: string; eventName: string }) {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const status = useSessionStatus();
  const loading = status === 'loading'; // a click must not send a logged-in user to login

  const book = () => {
    const target = paths.eventBooking(eventId);
    void navigate(user ? target : paths.login({ redirect: target }));
  };

  return (
    <Button
      size="lg"
      className="relative z-10"
      aria-label={`Book ${eventName}`}
      disabled={loading}
      onClick={book}
    >
      {loading && <Loader2 className="animate-spin" aria-hidden />}
      Book
    </Button>
  );
}

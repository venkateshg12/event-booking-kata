import { Share2 } from 'lucide-react';
import { toast } from 'sonner';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { Button } from '@/components/ui/button';
import { usePopup } from '@/hooks/usePopup';
import { eventLink } from '@/utils/navigation/eventLink';

// X3: the device's share sheet where there is one (phones), otherwise the link
// is copied. If even that is refused, the link is shown to copy by hand.
export function ShareButton({ eventId, name }: { eventId: string; name: string }) {
  const { show, popup } = usePopup();

  const share = async () => {
    const url = eventLink(paths.event(eventId));
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch (error) {
        // Closing the sheet is a choice; anything else falls back to copying.
        if ((error as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      show({
        type: 'error',
        title: "Couldn't copy the link",
        message: `Copy it from here: ${url}`,
      });
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => void share()}>
        <Share2 aria-hidden />
        Share
      </Button>
      <AlertPopup {...popup} />
    </>
  );
}

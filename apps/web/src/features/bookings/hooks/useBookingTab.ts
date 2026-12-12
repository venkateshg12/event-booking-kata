import { BOOKING_TABS, type BookingTab } from '@event-booking/shared';
import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

const isBookingTab = (value: string | null): value is BookingTab =>
  BOOKING_TABS.some((tab) => tab === value);

// The tab lives in the URL (/bookings?tab=past), so it survives a reload and
// can be linked. An unknown tab is All. "All" is left out of the URL, and each
// switch is a history entry, so Back returns to the tab before.
export function useBookingTab() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: BookingTab = isBookingTab(raw) ? raw : 'all';

  // The last tab asked for. The URL only follows on the next render, and Radix
  // reports one click twice (mouse down, then focus) before that.
  const asked = useRef(tab);
  useEffect(() => {
    asked.current = tab;
  }, [tab]);

  const setTab = useCallback(
    (next: BookingTab) => {
      if (next === asked.current) return; // one history entry per switch
      asked.current = next;
      setParams((current) => {
        const updated = new URLSearchParams(current);
        if (next === 'all') updated.delete('tab');
        else updated.set('tab', next);
        return updated;
      });
    },
    [setParams],
  );

  return { tab, setTab };
}

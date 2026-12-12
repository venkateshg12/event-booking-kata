import { BOOKING_TABS, type BookingTab } from '@event-booking/shared';

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const labels: Record<BookingTab, string> = {
  all: 'All',
  upcoming: 'Upcoming',
  past: 'Past',
  cancelled: 'Cancelled',
};

// All · Upcoming · Past · Cancelled. Only the buttons: the page shows the list.
export function BookingTabs({
  value,
  onChange,
}: {
  value: BookingTab;
  onChange: (tab: BookingTab) => void;
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as BookingTab)}>
      <TabsList>
        {BOOKING_TABS.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {labels[tab]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

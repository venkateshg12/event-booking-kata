import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import type { AdminTab } from '../hooks/useAdminTab';

// Upcoming · Past (E18). Only the buttons: the page shows the list.
export function AdminTabs({
  value,
  onChange,
}: {
  value: AdminTab;
  onChange: (tab: AdminTab) => void;
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as AdminTab)}>
      <TabsList>
        {/* No panel exists to point at, so no aria-controls (as in BookingTabs). */}
        <TabsTrigger value="upcoming" aria-controls={undefined}>
          Upcoming
        </TabsTrigger>
        <TabsTrigger value="past" aria-controls={undefined}>
          Past
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

import type { AdminStats } from '@event-booking/shared';

import { formatRupees } from '@/utils/format/price';

// The four totals, over the upcoming events or the past ones.
export function StatTiles({ stats, past }: { stats: AdminStats; past: boolean }) {
  const tiles = [
    [past ? 'Past events' : 'Upcoming events', String(stats.upcomingEvents)],
    ['Tickets sold', String(stats.ticketsSold)],
    ['Revenue', formatRupees(stats.revenue)],
    ['Average fill', `${Math.round(stats.averageFill * 100)}%`],
  ];

  return (
    <dl aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map(([label, value]) => (
        <div key={label} className="grid gap-1 rounded-2xl border bg-card p-4 shadow-sm">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

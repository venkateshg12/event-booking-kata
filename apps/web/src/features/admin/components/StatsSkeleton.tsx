import { Skeleton } from '@/components/ui/skeleton';

// The shape of the tiles and the table while they load.
export function StatsSkeleton() {
  return (
    <div role="status" aria-label="Loading stats" className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-20 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  );
}

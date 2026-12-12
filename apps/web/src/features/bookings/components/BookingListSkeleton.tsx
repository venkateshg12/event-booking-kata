import { Skeleton } from '@/components/ui/skeleton';

// Card-shaped placeholders in one column while the bookings load.
export function BookingListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading bookings" className="grid gap-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4 rounded-2xl border bg-white p-5">
          <Skeleton className="size-14 shrink-0 rounded-xl" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

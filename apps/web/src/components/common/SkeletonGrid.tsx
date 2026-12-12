import { Skeleton } from '@/components/ui/skeleton';

// Card-shaped placeholders while the first page loads (never a spinner).
export function SkeletonGrid({ count = 6, label }: { count?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="grid gap-4 rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <Skeleton className="size-14 rounded-xl" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
          <div className="mt-2 flex items-center justify-between">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

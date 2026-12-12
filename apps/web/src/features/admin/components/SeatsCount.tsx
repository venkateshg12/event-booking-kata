import { FEW_SEATS } from '@/utils/format/seats';
import { cn } from '@/lib/utils';

// The seats left: amber at 10 or fewer, red at 0 (DESIGN §5.9).
export function SeatsCount({ seats }: { seats: number }) {
  return (
    <span
      className={cn(
        'tabular-nums',
        seats === 0 && 'font-medium text-red-600',
        seats > 0 && seats <= FEW_SEATS && 'font-medium text-amber-600',
      )}
    >
      {seats}
    </span>
  );
}

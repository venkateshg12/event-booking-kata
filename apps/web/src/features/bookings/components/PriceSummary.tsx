import { formatPrice } from '@/utils/format/price';

// What it costs: "2 × ₹500 … ₹1,000", then the total. Nothing is charged
// here, so this is the whole "checkout".
export function PriceSummary({ tickets, price }: { tickets: number; price: number }) {
  const total = formatPrice(price * tickets);

  return (
    <div role="group" aria-label="Price summary" className="grid gap-2 text-sm">
      {price > 0 && (
        <div className="flex justify-between text-muted-foreground tabular-nums">
          <span>{`${tickets} × ${formatPrice(price)}`}</span>
          <span>{total}</span>
        </div>
      )}
      <div className="flex justify-between border-t pt-2 font-semibold text-foreground tabular-nums">
        <span>Total</span>
        <span>{total}</span>
      </div>
    </div>
  );
}

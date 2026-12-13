// How full an event is, as a bar. The percentage is written beside it, so
// colour is never the only sign. A plain element: a library's bar would add
// to what every visitor downloads.
export function FillBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 w-24 overflow-hidden rounded-full bg-muted"
    >
      <div
        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

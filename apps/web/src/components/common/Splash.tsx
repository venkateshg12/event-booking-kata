// Shown while the first session check is still running, on pages that
// depend on it. Public pages never wait for it.
export function Splash({ label = 'Loading your account' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4"
    >
      <span className="flex items-center gap-2 font-semibold text-zinc-900">
        <span className="size-2 rounded-full bg-indigo-600" aria-hidden />
        Event Booking
      </span>
      <span
        className="size-5 animate-spin rounded-full border-2 border-zinc-200 border-t-indigo-600 motion-reduce:animate-none"
        aria-hidden
      />
    </div>
  );
}

// The app's frame. W2 replaces the inside with the router and the real top bar.
export function App() {
  return (
    <>
      <header className="sticky top-0 border-b bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <span className="flex items-center gap-2 font-semibold text-zinc-900">
            <span className="size-2 rounded-full bg-indigo-600" aria-hidden />
            Event Booking
          </span>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6" />
    </>
  );
}

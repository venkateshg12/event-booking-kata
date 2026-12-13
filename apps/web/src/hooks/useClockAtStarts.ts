import { useEffect, useMemo, useState } from 'react';

// The longest one wait. A laptop that sleeps can run its timers late by hours,
// and setTimeout runs a delay over about 24.8 days at once, so a far start is
// waited for in short steps.
const CHECK_EVERY_MS = 30_000;

// "Now", for anything that changes when an event starts (Book, Cancel). It
// moves on when one of these start times passes, so a page left open changes
// at that moment; until then it causes no render. Looking at the tab again
// checks at once. With no start time still ahead it does nothing at all.
export function useClockAtStarts(starts: string[]): Date {
  const [passed, setPassed] = useState(0);
  // Taken again for another set of start times, and whenever one passes.
  const key = starts.join();
  const now = useMemo(() => new Date(), [key, passed]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = Math.min(
    ...starts.map((start) => Date.parse(start)).filter((time) => time > now.getTime()),
  );

  useEffect(() => {
    if (next === Infinity) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      if (Date.now() >= next) setPassed((count) => count + 1);
      else wait();
    };
    const wait = () => {
      timer = setTimeout(check, Math.min(Math.max(next - Date.now(), 0), CHECK_EVERY_MS));
    };
    wait();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [next]);

  return now;
}

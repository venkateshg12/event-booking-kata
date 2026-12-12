import { useEffect, useState } from 'react';

// A laptop that sleeps can run its timers late by hours, so no single timer
// for midnight: the date is looked at twice a minute, and whenever the tab is
// looked at again.
const CHECK_EVERY_MS = 30_000;

const today = () => new Date().toDateString();

// Renders the component again when the viewer's date changes, for anything
// worked out from "today". While `watching` is false it does nothing at all.
// The same date changes nothing: React skips a state that has not changed.
export function useRerenderOnNewDay(watching: boolean) {
  const [, setDay] = useState(today);

  useEffect(() => {
    if (!watching) return;
    const check = () => setDay(today());
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [watching]);
}

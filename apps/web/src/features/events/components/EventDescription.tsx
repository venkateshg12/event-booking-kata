import { useId } from 'react';

// E17: plain text, with its line breaks. React writes it as text, so anything
// that looks like HTML is shown as typed.
export function EventDescription({ text }: { text: string }) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="grid gap-2">
      <h2 id={headingId} className="text-lg font-semibold">
        About this event
      </h2>
      <p className="wrap-anywhere whitespace-pre-line text-zinc-700 dark:text-zinc-300">{text}</p>
    </section>
  );
}

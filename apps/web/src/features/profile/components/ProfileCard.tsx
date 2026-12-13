import { useId, type ReactNode } from 'react';

type Props = {
  title: string;
  // Lists it as a region named by its heading. The forms don't need that: the
  // heading is enough, and their fields would share the region's words.
  region?: boolean;
  children: ReactNode;
};

export function ProfileCard({ title, region = false, children }: Props) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={region ? headingId : undefined}
      className="grid gap-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-6"
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

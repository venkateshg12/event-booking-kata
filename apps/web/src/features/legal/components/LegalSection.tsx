import type { ReactNode } from 'react';

// Where people write about their data; also the support email on Google's consent screen.
export const CONTACT_EMAIL = 'kataproject12@gmail.com';

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 text-foreground">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

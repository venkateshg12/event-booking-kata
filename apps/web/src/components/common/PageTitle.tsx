import type { ReactNode } from 'react';

// The page's one <h1>. It can take focus, so after a navigation the layout
// moves focus here and screen readers announce the new page.
export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1
      tabIndex={-1}
      className="text-3xl font-semibold tracking-tight text-foreground outline-none"
    >
      {children}
    </h1>
  );
}

import type { ReactNode } from 'react';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

// The one centred card every auth page uses (DESIGN §5.1).
export function AuthCard({ title, subtitle, children, footer }: Props) {
  return (
    <div className="rounded-xl border bg-white p-6 shadow-sm">
      <div className="mb-6 grid gap-1">
        <h1 tabIndex={-1} className="text-xl font-semibold text-zinc-900 outline-none">
          {title}
        </h1>
        {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {children}
      {footer && <div className="mt-6 text-center text-sm text-zinc-500">{footer}</div>}
    </div>
  );
}

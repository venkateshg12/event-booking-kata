import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type Props = { icon: LucideIcon; title: string; text?: string; action?: ReactNode };

// Nothing to show: an icon, what it means, and at most one thing to do.
export function EmptyState({ icon: Icon, title, text, action }: Props) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
      <Icon className="size-10 text-zinc-400" aria-hidden />
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {text && <p className="max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action}
    </div>
  );
}

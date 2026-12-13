import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export type PopupContent = {
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message: string;
  // A second, separate line under the message.
  note?: string;
  actionLabel?: string;
  // Runs when the main button is pressed. Closing any other way does not run it.
  onAction?: () => void;
};

type Props = {
  content: PopupContent | null;
  onClose: () => void;
};

const icons = {
  success: <CheckCircle2 className="size-12 text-emerald-600" aria-hidden />,
  error: <AlertCircle className="size-12 text-red-600" aria-hidden />,
  info: <Info className="size-12 text-blue-600" aria-hidden />,
  warning: <AlertTriangle className="size-12 text-amber-600" aria-hidden />,
};

// The one popup for every message that needs an answer (docs/design.md §6).
export function AlertPopup({ content, onClose }: Props) {
  if (!content) return null;
  const { type, title, message, note, actionLabel = 'OK', onAction } = content;

  const handleAction = () => {
    onClose();
    onAction?.();
  };

  return (
    // Dialog handles the backdrop, the Escape key, scroll lock and keyboard focus.
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader className="items-center gap-3 text-center sm:text-center">
          {icons[type]}
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
          {note && <p className="text-muted-foreground text-sm">{note}</p>}
        </DialogHeader>
        <Button className="w-full" onClick={handleAction}>
          {actionLabel}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

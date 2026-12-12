# Popups

One popup for every message in the app: success, error, info and warning.
Build this with the frontend.

## How it fits together

```
page → usePopup() → <AlertPopup /> → shadcn Dialog
```

| Piece           | Job                                                     |
| --------------- | ------------------------------------------------------- |
| shadcn `Dialog` | Behaviour: backdrop, Escape key, scroll lock, focus     |
| `AlertPopup`    | Look: icon for the type, title, message, one button     |
| `usePopup`      | State: pages call `show(...)` instead of managing flags |
| `errorMessage`  | Turns an API error into text for the user               |

## Setup

```bash
cd apps/web
pnpm dlx shadcn@latest add dialog button
```

## Code

### 🟢 `apps/web/src/components/common/AlertPopup.tsx`

```tsx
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
  actionLabel?: string;
  // Runs when the main button is pressed. Closing any other way does not run it.
  onAction?: () => void;
};

type Props = {
  content: PopupContent | null;
  onClose: () => void;
};

export function AlertPopup({ content, onClose }: Props) {
  if (!content) return null;
  const { type, title, message, actionLabel = 'OK', onAction } = content;

  const handleAction = () => {
    onClose();
    onAction?.();
  };

  return (
    // Dialog handles the backdrop, the Escape key, scroll lock and keyboard focus.
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center gap-3 text-center sm:text-center">
          {type === 'success' && <CheckCircle2 className="size-12 text-emerald-600" aria-hidden />}
          {type === 'error' && <AlertCircle className="size-12 text-red-600" aria-hidden />}
          {type === 'info' && <Info className="size-12 text-blue-600" aria-hidden />}
          {type === 'warning' && <AlertTriangle className="size-12 text-amber-600" aria-hidden />}
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogHeader>
        <Button className="w-full" onClick={handleAction}>
          {actionLabel}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
```

### 🟢 `apps/web/src/hooks/ui/usePopup.ts`

```ts
import { useState } from 'react';

import type { PopupContent } from '@/components/common/AlertPopup';

// One popup per page: call show(...) to open it, and spread `popup` onto <AlertPopup />.
export function usePopup() {
  const [content, setContent] = useState<PopupContent | null>(null);

  return {
    show: setContent,
    popup: { content, onClose: () => setContent(null) },
  };
}
```

### 🟢 `apps/web/src/lib/errorMessage.ts`

```ts
import { isAxiosError } from 'axios';

// The API sends { errors: [{ message }] }. Anything else gets a general message.
export const errorMessage = (error: unknown): string =>
  (isAxiosError(error) && error.response?.data?.errors?.[0]?.message) ||
  'Something went wrong. Please try again.';
```

## Using it in a page

```tsx
const navigate = useNavigate();
const { show, popup } = usePopup();
const { mutate: signUp } = useRegister();

const onSubmit = (values: RegisterSchema) =>
  signUp(values, {
    onSuccess: () =>
      show({
        type: 'success',
        title: 'Check your email',
        message: 'We sent you an activation link. Check your spam folder too.',
        actionLabel: 'Go to login',
        onAction: () => navigate('/login'),
      }),
    onError: (error) =>
      show({ type: 'error', title: 'Could not sign up', message: errorMessage(error) }),
  });

return (
  <>
    {/* the form */}
    <AlertPopup {...popup} />
  </>
);
```

## Where to use it

| When                                | Type      | Button           |
| ----------------------------------- | --------- | ---------------- |
| Registered                          | `success` | Go to login      |
| Login before activating the account | `info`    | OK               |
| Forgot password sent                | `success` | Back to login    |
| Password changed                    | `success` | Log in           |
| Booking confirmed                   | `success` | View my bookings |
| Before cancelling a booking         | `warning` | Yes, cancel it   |
| Admin, before deleting an event     | `warning` | Yes, delete it   |
| Any failed request                  | `error`   | OK               |

For the two warnings, closing the popup without pressing the button does nothing.

The API has already emailed a fresh link when it returns `EMAIL_NOT_VERIFIED`, so the popup only says so.

import { Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';

import { AuthCard } from '../components/AuthCard';
import { useVerifyEmail } from '../hooks/useAuthMutations';

// DESIGN §5.3: the link in the activation email. Logs the user in.
export function VerifyEmailPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { show, popup } = usePopup();
  const { mutate } = useVerifyEmail();
  // The link works once. StrictMode runs effects twice in development, and
  // a second call would fail and say "Link expired" to a user who just
  // succeeded, so the ref makes sure it is sent once (routing-and-auth §7).
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    mutate(token, {
      onSuccess: () => {
        toast.success('Account activated');
        void navigate(paths.events, { replace: true });
      },
      onError: (error) => {
        const apiError = toApiError(error);
        show(
          apiError.status === 400
            ? {
                type: 'error',
                title: 'Link expired',
                message: `${apiError.message}. Log in and we will email you a new one.`,
                actionLabel: 'Back to login',
                onAction: () => void navigate(paths.login()),
              }
            : {
                type: 'error',
                title: 'Could not activate your account',
                message: apiError.message,
                actionLabel: 'Back to login',
                onAction: () => void navigate(paths.login()),
              },
        );
      },
    });
  }, [mutate, navigate, show, token]);

  return (
    <AuthCard title="Activate your account">
      <p role="status" className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Activating your account…
      </p>
      <AlertPopup {...popup} />
    </AuthCard>
  );
}

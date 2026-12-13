import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { loadGoogleScript } from '../google/loadGsi';
import { useGoogleLogin } from '../hooks/useAuthMutations';
import { safeRedirect } from '../session/safeRedirect';

// "Continue with Google" on the login and register pages. Hidden when no
// client ID is set. Success works like a login: back where the user came from.
export function GoogleSignInButton() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const container = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect');
  const { mutate, isError } = useGoogleLogin();

  useEffect(() => {
    if (!clientId) return;
    let active = true;

    loadGoogleScript()
      .then(() => {
        if (!active || !window.google || !container.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) =>
            mutate(credential, {
              onSuccess: () => void navigate(safeRedirect(redirect), { replace: true }),
            }),
        });
        window.google.accounts.id.renderButton(container.current, {
          text: 'continue_with',
          width: 320,
        });
      })
      .catch((error: unknown) => console.error(error));

    return () => {
      active = false;
    };
  }, [clientId, mutate, navigate, redirect]);

  if (!clientId) return null;

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-3 text-muted-foreground text-xs">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <div ref={container} data-testid="google-button" className="flex min-h-10 justify-center" />
      {isError && (
        <p role="alert" className="text-center text-sm text-red-600 dark:text-red-400">
          Google sign-in failed. Please try again.
        </p>
      )}
    </div>
  );
}

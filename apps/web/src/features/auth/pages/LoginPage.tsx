import { zodResolver } from '@hookform/resolvers/zod';
import { loginInSchema } from '@event-booking/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { FormAlert } from '@/components/common/FormAlert';
import { FormField } from '@/components/common/FormField';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';

import { AuthCard } from '../components/AuthCard';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PasswordInput } from '@/components/common/PasswordInput';
import { SubmitButton } from '@/components/common/SubmitButton';
import { useLogin } from '../hooks/useAuthMutations';
import { safeRedirect } from '../session/safeRedirect';

type Fields = z.input<typeof loginInSchema>;

// DESIGN §5.2. After logging in, back to the page the user first asked for.
export function LoginPage() {
  const navigate = useNavigate();
  const redirect = useSearchParams()[0].get('redirect') ?? undefined;
  const { show, popup } = usePopup();
  const [failed, setFailed] = useState<string | null>(null);
  const { mutate, isPending } = useLogin();
  const { register, handleSubmit, formState } = useForm<
    Fields,
    unknown,
    z.output<typeof loginInSchema>
  >({
    resolver: zodResolver(loginInSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((values) => {
    setFailed(null);
    mutate(values, {
      onSuccess: () => void navigate(safeRedirect(redirect ?? null), { replace: true }),
      onError: (error) => {
        const apiError = toApiError(error);
        if (apiError.status === 401) return setFailed('Invalid email or password'); // never which one
        if (apiError.status === 429) return setFailed(apiError.message); // "Try again in …"
        if (apiError.code === 'EMAIL_NOT_VERIFIED') {
          // The API has already emailed a new link, so the popup only says so.
          return show({ type: 'info', title: 'Activate your account', message: apiError.message });
        }
        show({ type: 'error', title: 'Could not log in', message: apiError.message });
      },
    });
  });

  return (
    <AuthCard
      title="Log in"
      subtitle="Welcome back."
      footer={
        <>
          New here?{' '}
          <Link
            to={paths.register({ redirect })}
            className="font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="grid gap-4">
        <fieldset disabled={isPending} className="grid gap-4">
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <FormField
            label="Password"
            autoComplete="current-password"
            error={errors.password?.message}
            labelAside={
              <Link
                to={paths.forgotPassword}
                className="text-sm text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
              >
                Forgot password?
              </Link>
            }
            renderInput={(props) => <PasswordInput {...props} />}
            {...register('password')}
          />
          <FormAlert message={failed} />
          <SubmitButton pending={isPending} label="Log in" pendingLabel="Logging in…" />
        </fieldset>
      </form>
      <div className="mt-4">
        <GoogleSignInButton />
      </div>
      <AlertPopup {...popup} />
    </AuthCard>
  );
}

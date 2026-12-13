import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema } from '@event-booking/shared';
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
import { useRegister } from '../hooks/useAuthMutations';

type Fields = z.input<typeof registerSchema>;
const FIELDS = ['name', 'email', 'password', 'confirmPassword'] as const;

// DESIGN §5.1. Register does not log in: the user activates first.
export function RegisterPage() {
  const navigate = useNavigate();
  const redirect = useSearchParams()[0].get('redirect') ?? undefined;
  const { show, popup } = usePopup();
  const [limited, setLimited] = useState<string | null>(null);
  const { mutate, isPending } = useRegister();
  const { register, handleSubmit, setError, setFocus, formState } = useForm<
    Fields,
    unknown,
    z.output<typeof registerSchema>
  >({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });
  const { errors } = formState;

  const onSubmit = handleSubmit((values) => {
    setLimited(null);
    mutate(values, {
      onSuccess: () =>
        show({
          type: 'success',
          title: 'Check your email',
          message: 'We sent you an activation link. Check your spam folder too.',
          actionLabel: 'Go to login',
          onAction: () => void navigate(paths.login({ redirect })),
        }),
      onError: (error) => {
        const apiError = toApiError(error);
        // A reached limit is shown under the form, next to what was tried.
        if (apiError.status === 429) return setLimited(apiError.message);
        // The API's 409 names no field, but it is always about the email.
        const fieldErrors =
          apiError.status === 409 ? { email: 'Email is already registered' } : apiError.fieldErrors;
        const known = FIELDS.filter((field) => fieldErrors[field]);
        if (known.length) {
          for (const field of known) setError(field, { message: fieldErrors[field] });
          // After the form is enabled again, so the field can take focus.
          setTimeout(() => setFocus(known[0]!));
          return;
        }
        show({ type: 'error', title: 'Could not sign up', message: apiError.message });
      },
    });
  });

  return (
    <AuthCard
      title="Create your account"
      subtitle="Book tickets in a few clicks."
      footer={
        <>
          Have an account?{' '}
          <Link
            to={paths.login({ redirect })}
            className="font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
          >
            Log in
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="grid gap-4">
        <fieldset disabled={isPending} className="grid gap-4">
          <FormField
            label="Name"
            autoComplete="name"
            error={errors.name?.message}
            {...register('name')}
          />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <FormField
            label="Password"
            autoComplete="new-password"
            hint="At least 8 characters"
            error={errors.password?.message}
            renderInput={(props) => <PasswordInput {...props} />}
            {...register('password')}
          />
          <FormField
            label="Confirm password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            renderInput={(props) => <PasswordInput {...props} />}
            {...register('confirmPassword')}
          />
          <FormAlert message={limited} />
          <SubmitButton
            pending={isPending}
            label="Create account"
            pendingLabel="Creating account…"
          />
        </fieldset>
      </form>
      <div className="mt-4">
        <GoogleSignInButton />
      </div>
      <AlertPopup {...popup} />
    </AuthCard>
  );
}

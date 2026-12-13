import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import type { z } from 'zod';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { FormField } from '@/components/common/FormField';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';

import { AuthCard } from '../components/AuthCard';
import { PasswordInput } from '@/components/common/PasswordInput';
import { SubmitButton } from '@/components/common/SubmitButton';
import { useResetPassword } from '../hooks/useAuthMutations';
import { resetPasswordFormSchema, type ResetPasswordForm } from '../schemas';

// DESIGN §5.5: the link in the reset email.
export function ResetPasswordPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { show, popup } = usePopup();
  const [expired, setExpired] = useState(false);
  const { mutate, isPending } = useResetPassword();
  const { register, handleSubmit, setError, formState } = useForm<
    ResetPasswordForm,
    unknown,
    z.output<typeof resetPasswordFormSchema>
  >({
    resolver: zodResolver(resetPasswordFormSchema),
    mode: 'onTouched',
    defaultValues: { password: '', confirmPassword: '' },
  });
  const { errors } = formState;

  // Only `password` goes to the API: the confirm check is the browser's job.
  const onSubmit = handleSubmit(({ password }) => {
    setExpired(false);
    mutate(
      { token, password },
      {
        onSuccess: () =>
          show({
            type: 'success',
            title: 'Password changed',
            message: 'Your new password is saved. You have been logged out on every other device.',
            actionLabel: 'Log in',
            onAction: () => void navigate(paths.login()),
          }),
        onError: (error) => {
          const apiError = toApiError(error);
          if (apiError.fieldErrors.password) {
            return setError('password', { message: apiError.fieldErrors.password });
          }
          if (apiError.status === 400) return setExpired(true);
          show({ type: 'error', title: 'Could not save the password', message: apiError.message });
        },
      },
    );
  });

  return (
    <AuthCard title="Choose a new password">
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={isPending} className="grid gap-4">
          <FormField
            label="New password"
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
          {expired && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              <span>This link is invalid or has expired</span>.{' '}
              <Link
                to={paths.forgotPassword}
                className="font-medium underline hover:text-foreground"
              >
                Request a new link
              </Link>
            </p>
          )}
          <SubmitButton pending={isPending} label="Save password" pendingLabel="Saving…" />
        </fieldset>
      </form>
      <AlertPopup {...popup} />
    </AuthCard>
  );
}

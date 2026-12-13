import { zodResolver } from '@hookform/resolvers/zod';
import { emailSchema } from '@event-booking/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { FormAlert } from '@/components/common/FormAlert';
import { FormField } from '@/components/common/FormField';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';

import { AuthCard } from '../components/AuthCard';
import { SubmitButton } from '@/components/common/SubmitButton';
import { useForgotPassword } from '../hooks/useAuthMutations';

// DESIGN §5.4. The reply is the same whether or not the account exists, so
// nobody can use this page to find out who has an account.
export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { show, popup } = usePopup();
  const [limited, setLimited] = useState<string | null>(null);
  const { mutate, isPending } = useForgotPassword();
  const { register, handleSubmit, setError, formState } = useForm<
    z.input<typeof emailSchema>,
    unknown,
    z.output<typeof emailSchema>
  >({
    resolver: zodResolver(emailSchema),
    mode: 'onTouched',
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(({ email }) => {
    setLimited(null);
    mutate(email, {
      onSuccess: () =>
        show({
          type: 'success',
          title: 'Check your email',
          message:
            'If an account with that email exists, we have sent a reset link. Check your spam folder too.',
          actionLabel: 'Back to login',
          onAction: () => void navigate(paths.login()),
        }),
      onError: (error) => {
        const apiError = toApiError(error);
        // A reached limit is shown under the form, next to what was tried.
        if (apiError.status === 429) return setLimited(apiError.message);
        if (apiError.fieldErrors.email)
          return setError('email', { message: apiError.fieldErrors.email });
        show({ type: 'error', title: 'Could not send the link', message: apiError.message });
      },
    });
  });

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We will email you a link to choose a new one."
      footer={
        <Link
          to={paths.login()}
          className="font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
        >
          Back to login
        </Link>
      }
    >
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={isPending} className="grid gap-4">
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            error={formState.errors.email?.message}
            {...register('email')}
          />
          <FormAlert message={limited} />
          <SubmitButton pending={isPending} label="Send reset link" pendingLabel="Sending…" />
        </fieldset>
      </form>
      <AlertPopup {...popup} />
    </AuthCard>
  );
}

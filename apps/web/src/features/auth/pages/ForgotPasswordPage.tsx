import { zodResolver } from '@hookform/resolvers/zod';
import { emailSchema } from '@event-booking/shared';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';

import { paths } from '@/app/router/paths';
import { AlertPopup } from '@/components/common/AlertPopup';
import { FormField } from '@/components/common/FormField';
import { usePopup } from '@/hooks/usePopup';
import { toApiError } from '@/lib/apiError';

import { AuthCard } from '../components/AuthCard';
import { SubmitButton } from '../components/SubmitButton';
import { useForgotPassword } from '../hooks/useAuthMutations';
import { friendlyErrors } from '../schemas';

// DESIGN §5.4. The reply is the same whether or not the account exists, so
// nobody can use this page to find out who has an account.
export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { show, popup } = usePopup();
  const { mutate, isPending } = useForgotPassword();
  const { register, handleSubmit, setError, formState } = useForm<
    z.input<typeof emailSchema>,
    unknown,
    z.output<typeof emailSchema>
  >({
    resolver: zodResolver(emailSchema, friendlyErrors),
    mode: 'onTouched',
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(({ email }) =>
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
        if (apiError.fieldErrors.email)
          return setError('email', { message: apiError.fieldErrors.email });
        show({ type: 'error', title: 'Could not send the link', message: apiError.message });
      },
    }),
  );

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We will email you a link to choose a new one."
      footer={
        <Link to={paths.login()} className="font-medium text-indigo-600">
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
          <SubmitButton pending={isPending} label="Send reset link" pendingLabel="Sending…" />
        </fieldset>
      </form>
      <AlertPopup {...popup} />
    </AuthCard>
  );
}

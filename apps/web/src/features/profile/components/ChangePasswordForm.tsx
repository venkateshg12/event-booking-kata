import { zodResolver } from '@hookform/resolvers/zod';
import type { PublicUser } from '@event-booking/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { FormAlert } from '@/components/common/FormAlert';
import { FormField } from '@/components/common/FormField';
import { PasswordInput } from '@/components/common/PasswordInput';
import { SubmitButton } from '@/components/common/SubmitButton';
import { toApiError } from '@/lib/apiError';

import { useChangePassword } from '../hooks/useProfileMutations';
import { changePasswordFormSchema, type ChangePasswordForm as Form } from '../schemas';
import { ProfileCard } from './ProfileCard';

const EMPTY: Form = { currentPassword: '', password: '', confirmPassword: '' };

// U1. A Google-only account has no password to give, so it gets the way to make one.
export function ChangePasswordForm({ user }: { user: PublicUser }) {
  return (
    <ProfileCard title="Password">
      {user.hasPassword ? (
        <Fields email={user.email} />
      ) : (
        <p className="text-sm text-muted-foreground">
          You sign in with Google. To add a password, log out and use Forgot password on the login
          page.
        </p>
      )}
    </ProfileCard>
  );
}

function Fields({ email }: { email: string }) {
  const { mutate, isPending } = useChangePassword();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState } = useForm<
    Form,
    unknown,
    z.output<typeof changePasswordFormSchema>
  >({
    resolver: zodResolver(changePasswordFormSchema),
    mode: 'onTouched',
    defaultValues: EMPTY,
  });
  const { errors } = formState;

  // The confirm box stays in the browser.
  const onSubmit = handleSubmit(({ currentPassword, password }) => {
    setProblem(null);
    mutate(
      { currentPassword, password },
      {
        onSuccess: () => {
          reset(EMPTY);
          toast.success('Password changed. Other devices were logged out.');
        },
        onError: (error) => {
          const { message, fieldErrors } = toApiError(error);
          const field = (['currentPassword', 'password'] as const).find((key) => fieldErrors[key]);
          if (field) return setError(field, { message: fieldErrors[field] });
          setProblem(message);
        },
      },
    );
  });

  return (
    <form noValidate onSubmit={onSubmit}>
      <fieldset disabled={isPending} className="grid gap-4">
        {/* Tells a password manager which account the new password is for. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <FormField
          label="Current password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          renderInput={(props) => <PasswordInput {...props} />}
          {...register('currentPassword')}
        />
        <FormField
          label="New password"
          autoComplete="new-password"
          hint="At least 8 characters"
          error={errors.password?.message}
          renderInput={(props) => <PasswordInput {...props} />}
          {...register('password')}
        />
        <FormField
          label="Confirm new password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          renderInput={(props) => <PasswordInput {...props} />}
          {...register('confirmPassword')}
        />
        <FormAlert message={problem} />
        <SubmitButton pending={isPending} label="Change password" pendingLabel="Saving…" />
      </fieldset>
    </form>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { updateNameSchema, type PublicUser } from '@event-booking/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { FormAlert } from '@/components/common/FormAlert';
import { FormField } from '@/components/common/FormField';
import { SubmitButton } from '@/components/common/SubmitButton';
import { toApiError } from '@/lib/apiError';

import { useUpdateName } from '../hooks/useProfileMutations';
import { ProfileCard } from './ProfileCard';

export function NameForm({ user }: { user: PublicUser }) {
  const { mutate, isPending } = useUpdateName();
  const [problem, setProblem] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState } = useForm<{ name: string }>({
    resolver: zodResolver(updateNameSchema),
    mode: 'onTouched',
    defaultValues: { name: user.name },
  });

  const onSubmit = handleSubmit(({ name }) => {
    setProblem(null);
    mutate(name, {
      onSuccess: (saved) => {
        reset({ name: saved.name }); // as saved: without the spaces around it
        toast.success('Name updated');
      },
      onError: (error) => {
        const { message, fieldErrors } = toApiError(error);
        if (fieldErrors.name) return setError('name', { message: fieldErrors.name });
        setProblem(message);
      },
    });
  });

  return (
    <ProfileCard title="Change your name">
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={isPending} className="grid gap-4">
          <FormField
            label="Name"
            autoComplete="name"
            error={formState.errors.name?.message}
            {...register('name')}
          />
          <FormAlert message={problem} />
          <SubmitButton pending={isPending} label="Save name" pendingLabel="Saving…" />
        </fieldset>
      </form>
    </ProfileCard>
  );
}

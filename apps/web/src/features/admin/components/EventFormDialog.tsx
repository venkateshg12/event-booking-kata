import { zodResolver } from '@hookform/resolvers/zod';
import type { PublicEvent } from '@event-booking/shared';
import { EVENT_CATEGORIES } from '@event-booking/shared';
import { Loader2 } from 'lucide-react';
import { useId, type ChangeEvent } from 'react';
import { useForm, useWatch, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { toApiError } from '@/lib/apiError';
import { categoryLabel } from '@/utils/events/categories';

import { useCreateEvent, useUpdateEvent } from '../hooks/useEventMutations';
import {
  CODE_TAKEN,
  createEventFormSchema,
  emptyEventForm,
  eventToForm,
  updateEventFormSchema,
  type CreateEventForm,
} from '../schemas';
import { DescriptionField } from './DescriptionField';

type Props = {
  event?: PublicEvent; // set when editing; leave out to create
  onClose: () => void;
  // The server refused it. `close` says whether the form is pointless now
  // (the event started or is gone) or the admin may fix it and try again.
  onProblem: (message: string, close: boolean) => void;
};

type Field = FieldPath<CreateEventForm>;
const FIELDS: Field[] = [
  'code',
  'name',
  'venue',
  'category',
  'startsAt',
  'price',
  'seatsAvailable',
  'description',
];

// The New / Edit event dialog (DESIGN §5.9). Seats only when creating (E6).
export function EventFormDialog({ event, onClose, onProblem }: Props) {
  const editing = event !== undefined;
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const isPending = create.isPending || update.isPending;
  const categoryId = useId();

  const { register, handleSubmit, setError, control, formState } = useForm<CreateEventForm>({
    // Editing has no seats, so it uses the schema without them.
    resolver: zodResolver(editing ? updateEventFormSchema : createEventFormSchema) as never,
    defaultValues: event ? { ...emptyEventForm, ...eventToForm(event) } : emptyEventForm,
  });
  const { errors } = formState;
  const description = useWatch({ control, name: 'description' });

  const saved = () => {
    toast.success('Event saved');
    onClose();
  };

  const failed = (error: unknown) => {
    const { status, message, fieldErrors } = toApiError(error);
    if (status === 409 && message === CODE_TAKEN) {
      setError('code', { message });
      return;
    }
    const known = FIELDS.filter((field) => fieldErrors[field]);
    if (known.length) {
      for (const field of known) setError(field, { message: fieldErrors[field] });
      return;
    }
    // Started or gone: nothing to fix in the form. Anything else: keep it open.
    onProblem(message, status === 404 || status === 409);
  };

  // Valid values arrive as the API's own shape: paise, ISO time, capital code.
  const onSubmit = handleSubmit((values) => {
    if (event) {
      update.mutate({ id: event.id, body: values as never }, { onSuccess: saved, onError: failed });
    } else {
      create.mutate(values as never, { onSuccess: saved, onError: failed });
    }
  });

  // Capitals as it is typed (E1), without sending the cursor to the end.
  const code = register('code');
  const upperCode = (changeEvent: ChangeEvent<HTMLInputElement>) => {
    const input = changeEvent.target;
    const { selectionStart, selectionEnd } = input;
    input.value = input.value.toUpperCase();
    input.setSelectionRange(selectionStart, selectionEnd);
    return code.onChange(changeEvent);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        showCloseButton={!isPending}
      >
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit event' : 'New event'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Seats change only by booking, cancelling and Add seats.'
              : 'Fill in the details. People can book as soon as you create it.'}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={onSubmit} className="grid gap-4">
          <fieldset disabled={isPending} className="grid gap-4">
            <FormField
              label="Code"
              autoComplete="off"
              hint="3 to 20 letters, numbers or hyphens"
              error={errors.code?.message}
              {...code}
              onChange={upperCode}
            />
            <FormField label="Name" error={errors.name?.message} {...register('name')} />
            <FormField label="Venue" error={errors.venue?.message} {...register('venue')} />
            <div className="grid gap-1.5">
              <Label htmlFor={categoryId}>Category</Label>
              <select
                id={categoryId}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                {...register('category')}
              >
                {EVENT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </select>
            </div>
            <FormField
              label="Starts"
              type="datetime-local"
              hint="Your local time"
              error={errors.startsAt?.message}
              {...register('startsAt')}
            />
            <FormField
              label="Price (₹)"
              inputMode="decimal"
              hint="0 for a free event"
              error={errors.price?.message}
              {...register('price')}
            />
            {!editing && (
              <FormField
                label="Seats"
                inputMode="numeric"
                error={errors.seatsAvailable?.message}
                {...register('seatsAvailable')}
              />
            )}
            <DescriptionField
              length={description?.length ?? 0}
              error={errors.description?.message}
              {...register('description')}
            />
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">
                {isPending && <Loader2 className="animate-spin" aria-hidden />}
                {isPending ? 'Saving…' : editing ? 'Save changes' : 'Create event'}
              </Button>
            </DialogFooter>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import type { PublicEvent } from '@event-booking/shared';
import { Loader2 } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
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
import { toApiError } from '@/lib/apiError';

import { useAddSeats } from '../hooks/useEventMutations';
import { addSeatsFormSchema, type AddSeatsForm } from '../schemas';

type Props = {
  event: PublicEvent;
  onClose: () => void;
  // The server refused it (the event started or is gone): the form is pointless now.
  onRejected: (message: string) => void;
};

// Add seats to an event (DESIGN §5.9): "Now 48, after: 73".
export function AddSeatsDialog({ event, onClose, onRejected }: Props) {
  const { mutate, isPending } = useAddSeats();
  const { register, handleSubmit, control, formState } = useForm<
    AddSeatsForm,
    unknown,
    z.output<typeof addSeatsFormSchema>
  >({
    resolver: zodResolver(addSeatsFormSchema),
    defaultValues: { seats: '' },
  });

  const typed = (useWatch({ control, name: 'seats' }) ?? '').trim();
  const adding = /^[1-9]\d*$/.test(typed) ? Number(typed) : null;
  const preview =
    adding === null
      ? `Now ${event.seatsAvailable}`
      : `Now ${event.seatsAvailable}, after: ${event.seatsAvailable + adding}`;

  const onSubmit = handleSubmit((values) =>
    mutate(
      { id: event.id, seats: values.seats },
      {
        onSuccess: () => {
          toast.success('Seats added');
          onClose();
        },
        onError: (error) => onRejected(toApiError(error).message),
      },
    ),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent className="sm:max-w-sm" showCloseButton={!isPending}>
        <DialogHeader>
          <DialogTitle>Add seats to {event.name}</DialogTitle>
          <DialogDescription>Seats can only be added, never taken away.</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={onSubmit} className="grid gap-4">
          <fieldset disabled={isPending} className="grid gap-4">
            <FormField
              label="Seats to add"
              type="number"
              inputMode="numeric"
              hint={preview}
              error={formState.errors.seats?.message}
              {...register('seats')}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">
                {isPending && <Loader2 className="animate-spin" aria-hidden />}
                {isPending ? 'Adding…' : 'Add seats'}
              </Button>
            </DialogFooter>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}

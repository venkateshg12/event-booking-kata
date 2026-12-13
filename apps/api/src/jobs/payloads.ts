import { z } from 'zod';

import { PermanentJobError } from './errors.js';

// What each job carries (backend/background-jobs §3): ids only, so the worker reads
// fresh data and no email address or rendered email sits in Redis.
const id = z.string().min(1);

const schemas = {
  'booking.confirmed': z.object({ bookingId: id }),
  'booking.cancelled': z.object({ bookingId: id }),
  'event.cancelled': z.object({ eventId: id }),
  'email.send': z.discriminatedUnion('template', [
    z.object({ template: z.literal('booking.confirmed'), bookingId: id }),
    z.object({ template: z.literal('booking.cancelled'), bookingId: id }),
    z.object({ template: z.literal('event.cancelled'), eventId: id, userId: id }),
  ]),
  // The worker makes the link (backend/background-jobs §3), so no token is in the job.
  'auth.activation': z.object({ userId: id }),
  'auth.reset': z.object({ userId: id }),
  'maintenance.cleanup': z.object({}),
};

export type JobName = keyof typeof schemas;
export type JobPayloads = { [N in JobName]: z.infer<(typeof schemas)[N]> };
export type EmailJob = JobPayloads['email.send'];

// Checked when a job starts: a malformed payload is a permanent failure,
// not five retries. Unknown fields are dropped.
export function parsePayload<N extends JobName>(name: N, payload: unknown): JobPayloads[N] {
  const result = schemas[name].safeParse(payload);
  if (!result.success) throw new PermanentJobError(`Malformed ${name} payload`);
  return result.data as JobPayloads[N];
}

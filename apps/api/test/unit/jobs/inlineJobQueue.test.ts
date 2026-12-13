import { describe, expect, it } from 'vitest';

import { PermanentJobError } from '../../../src/jobs/errors.js';
import { createInlineJobQueue } from '../../../src/jobs/jobQueue.js';
import type { Processors } from '../../../src/jobs/processors/index.js';

// Without REDIS_URL (backend/background-jobs §6): a job runs in the same process, at
// once. A temporary failure goes back to the caller (the relay retries the
// outbox row); a permanent one is logged and dropped, as BullMQ would.
const setup = (handle: (payload: unknown, job: { id: string }) => Promise<void>) => {
  const logged: string[] = [];
  const processors = {
    'booking.confirmed': handle,
    'booking.cancelled': handle,
    'event.cancelled': handle,
    'email.send': handle,
  } satisfies Processors;
  const queue = createInlineJobQueue(
    () => processors,
    (line) => void logged.push(line),
  );
  return { queue, logged };
};

describe('inline job queue', () => {
  it('runs the processor at once, with the payload and the job id', async () => {
    const seen: unknown[] = [];
    const { queue } = setup(async (payload, job) => void seen.push({ payload, id: job.id }));

    await queue.add('booking.confirmed', { bookingId: 'b1' }, { jobId: 'row-1' });

    expect(seen).toEqual([{ payload: { bookingId: 'b1' }, id: 'row-1' }]);
  });

  it('passes a temporary failure back, so it is tried again', async () => {
    const error = new Error('Gmail is down');
    const { queue } = setup(() => Promise.reject(error));

    await expect(queue.add('email.send', {} as never, { jobId: 'x' })).rejects.toBe(error);
  });

  it('logs and drops a permanent failure', async () => {
    const { queue, logged } = setup(() =>
      Promise.reject(new PermanentJobError('The booking no longer exists')),
    );

    await expect(
      queue.add('booking.confirmed', { bookingId: 'gone' }, { jobId: 'row-1' }),
    ).resolves.toBeUndefined();
    expect(logged).toEqual([expect.stringMatching(/row-1.*no longer exists/)]);
  });
});

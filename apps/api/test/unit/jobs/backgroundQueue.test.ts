import { describe, expect, it } from 'vitest';

import { inBackground, type JobQueue } from '../../../src/jobs/jobQueue.js';

// Without Redis, an auth email runs in the API process. The request must not
// wait for Gmail: that would be slow, and a slower forgot-password reply would
// tell that the account exists. So the job starts and the add returns at once.
const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

describe('inBackground', () => {
  it('starts the job and returns before it finishes', async () => {
    const running = deferred();
    const seen: unknown[] = [];
    const inner: JobQueue = {
      add: (name, payload, opts) => {
        seen.push({ name, payload, opts });
        return running.promise;
      },
    };

    await inBackground(inner, () => {}).add('auth.reset', { userId: 'u1' }, { jobId: 'j1' });

    expect(seen).toEqual([
      { name: 'auth.reset', payload: { userId: 'u1' }, opts: { jobId: 'j1' } },
    ]);
    running.resolve();
  });

  it('logs a failure instead of throwing it', async () => {
    const running = deferred();
    const logged: string[] = [];
    const inner: JobQueue = { add: () => running.promise };

    await inBackground(inner, (line) => void logged.push(line)).add(
      'auth.activation',
      { userId: 'u1' },
      { jobId: 'j1' },
    );
    running.reject(new Error('Gmail is down'));
    await new Promise((resolve) => setImmediate(resolve));

    expect(logged).toEqual([expect.stringContaining('Gmail is down')]);
  });
});

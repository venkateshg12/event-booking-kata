// Repositories call notify() once a transaction that wrote outbox rows has
// committed; the relay in the same process listens and runs at once, so it
// can sleep long while nothing happens (backend/background-jobs §3). In a separate
// worker process nobody listens, and the relay's own timer finds the rows.
export function createOutboxSignal() {
  const listeners: (() => unknown)[] = [];

  return {
    onNotify(listener: () => unknown) {
      listeners.push(listener);
    },

    // Never fails the write that called it: the row is saved either way.
    notify() {
      for (const listener of listeners) {
        try {
          const result = listener();
          if (result instanceof Promise) result.catch(() => {});
        } catch {
          // the relay's timer will find the row
        }
      }
    },
  };
}

export type OutboxSignal = ReturnType<typeof createOutboxSignal>;

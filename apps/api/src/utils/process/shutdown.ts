type Step = [name: string, run: () => Promise<void>];

type Options = {
  steps: Step[];
  exit: (code: number) => void;
  // Don't hang forever if a request or a job never finishes.
  timeoutMs?: number;
  log?: (line: string) => void;
};

// Graceful shutdown (backend/background-jobs §6), for server.ts and worker.ts: each step
// after the one before, the rest still run when one fails, and a hard exit
// if it all takes too long. A second signal changes nothing.
export function createShutdown({ steps, exit, timeoutMs = 10_000, log = console.log }: Options) {
  let running: Promise<void> | undefined;

  const run = async (signal: string) => {
    log(`${signal} received, shutting down`);
    const timer = setTimeout(() => {
      log(`Shutdown took longer than ${timeoutMs / 1000} s, exiting`);
      exit(1);
    }, timeoutMs);
    timer.unref?.();

    let failed = false;
    for (const [name, step] of steps) {
      try {
        await step();
      } catch (error) {
        failed = true;
        log(`Shutdown: ${name} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    clearTimeout(timer);
    exit(failed ? 1 : 0);
  };

  return (signal: string) => (running ??= run(signal));
}

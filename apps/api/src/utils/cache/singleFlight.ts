// When many requests miss the same key at once, one loader runs and the
// others wait for its answer (or its error). Per process.
export function createSingleFlight() {
  const running = new Map<string, Promise<unknown>>();

  return <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const existing = running.get(key);
    if (existing) return existing as Promise<T>;

    const flight = load().finally(() => running.delete(key));
    running.set(key, flight);
    return flight;
  };
}

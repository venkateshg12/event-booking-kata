// The cache in front of the public event reads (backend/caching). Every
// implementation answers the same; test/contracts/cache.contract.ts says how.

export type CacheNamespace = 'events';

export interface Cache {
  /**
   * The cached value, or the loader's result (which is then cached, unless it
   * is null). Never throws because of Redis; the loader's errors pass through.
   */
  getOrSet<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T>;
  /** The key for this namespace's current version, or null when the version can't be read. */
  key(namespace: CacheNamespace, ...parts: string[]): Promise<string | null>;
  /** Moves the namespace to a new version, so no old entry is read again. */
  bump(namespace: CacheNamespace): Promise<void>;
}

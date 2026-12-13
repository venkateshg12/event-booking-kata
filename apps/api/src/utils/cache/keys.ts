import { createHash } from 'node:crypto';

import type { CacheNamespace } from './types.js';

// The shape version: a deploy that changes what is cached makes it v2, and
// the new code never reads the old shape.
const PREFIX = 'cache:v1';

// Never expires, or a version number could be used again.
export const versionKey = (namespace: CacheNamespace) => `${PREFIX}:ver:${namespace}`;

export const entryKey = (namespace: CacheNamespace, version: number, ...parts: string[]) =>
  [PREFIX, namespace, version, ...parts].join(':');

type FilterValue = string | number | Date | undefined;

// One key for equivalent filters: empty values dropped, names sorted, dates
// as their instant. Text keeps its case (JavaScript and Postgres don't
// lowercase every letter alike). Null means no filter at all.
export function filtersKey(filters: Record<string, FilterValue>): string | null {
  const used = Object.entries(filters)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([name, value]) => [name, value instanceof Date ? value.toISOString() : value] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (used.length === 0) return null;
  return createHash('sha256').update(JSON.stringify(used)).digest('hex').slice(0, 16);
}

// ± 10 %, so entries written together don't all expire together and send a
// burst to the database.
export const withJitter = (ttlSeconds: number, random: () => number = Math.random) =>
  Math.max(1, Math.round(ttlSeconds * (0.9 + 0.2 * random())));

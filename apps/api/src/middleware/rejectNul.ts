import type { RequestHandler } from 'express';

import { BAD_REQUEST } from '../constants/http.js';
import { fail } from '../utils/api/apiEnvelope.js';

// Postgres text cannot hold the NUL character: a query with one fails, which
// would answer 500. So it is refused here, once, for every input.
const NUL = '\u0000';
const CANNOT_BE_SAVED = 'has a character that cannot be saved';

type Path = string[];

// The path to the first string holding a NUL. A loop, not recursion: a body
// nested thousands deep must not overflow the stack.
function findNul(input: unknown): Path | undefined {
  const pending: [unknown, Path][] = [[input, []]];
  while (pending.length > 0) {
    const [value, path] = pending.pop()!;
    if (typeof value === 'string' && value.includes(NUL)) return path;
    if (typeof value === 'object' && value !== null) {
      for (const [key, child] of Object.entries(value)) pending.push([child, [...path, key]]);
    }
  }
  return undefined;
}

// "currentPassword" → "Current password". For a list item, its list's name.
function label(path: Path) {
  const name = path.findLast((key) => !/^\d+$/.test(key));
  if (!name) return 'The request';
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const rejectNul: RequestHandler = (req, res, next) => {
  // In the address a NUL can only arrive encoded.
  if (req.path.includes('%00')) {
    res.status(BAD_REQUEST).json(fail({ message: `The address ${CANNOT_BE_SAVED}` }));
    return;
  }

  const found = findNul(req.query) ?? findNul(req.body);
  if (found) {
    res
      .status(BAD_REQUEST)
      .json(fail({ field: found.join('.'), message: `${label(found)} ${CANNOT_BE_SAVED}` }));
    return;
  }

  next();
};

import { describe, expect, it } from 'vitest';

import { safeRedirect } from './safeRedirect';

describe('safeRedirect', () => {
  it.each(['/bookings', '/bookings?tab=past', '/events/abc?book=1', '/admin/events?page=2'])(
    'keeps a path on our own site: %s',
    (path) => {
      expect(safeRedirect(path)).toBe(path);
    },
  );

  it.each([
    ['another site written as //', '//evil.com'],
    ['another site written as /\\', '/\\evil.com'],
    ['a full address', 'https://evil.com/events'],
    ['a script', 'javascript:alert(1)'],
    ['a relative path', 'bookings'],
    ['nothing', ''],
    ['no value', null],
  ])('goes to /events for %s', (_case, value) => {
    expect(safeRedirect(value)).toBe('/events');
  });

  it('uses the fallback it is given', () => {
    expect(safeRedirect(null, '/bookings')).toBe('/bookings');
  });
});

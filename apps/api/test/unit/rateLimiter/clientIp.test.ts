import { describe, expect, it } from 'vitest';

import { clientIp } from '../../../src/utils/rateLimiter/clientIp.js';

// The key for a guest. One home or phone gets a whole IPv6 /64, so the
// address is cut to that; IPv4 written as IPv6 is plain IPv4 again.
describe('clientIp', () => {
  it.each([
    ['203.0.113.5', '203.0.113.5'],
    ['::ffff:203.0.113.5', '203.0.113.5'],
    ['2001:db8:abcd:12:1:2:3:4', '2001:db8:abcd:12::/64'],
    ['2001:DB8:ABCD:0012::1', '2001:db8:abcd:12::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('%s → %s', (ip, key) => {
    expect(clientIp(ip)).toBe(key);
  });

  it('two addresses in one /64 are one client', () => {
    expect(clientIp('2001:db8:1:2:aaaa::1')).toBe(clientIp('2001:db8:1:2:bbbb::2'));
  });

  it('uses "unknown" when there is no address', () => {
    expect(clientIp(undefined)).toBe('unknown');
  });
});

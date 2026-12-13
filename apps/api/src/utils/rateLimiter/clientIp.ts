import { isIPv6 } from 'node:net';

// The key for a guest (backend/rate-limiting §4). Express's req.ip, after `trust proxy`
// has picked the real address out of X-Forwarded-For.
// - IPv4 written as IPv6 (::ffff:1.2.3.4) is plain IPv4 again.
// - IPv6 is cut to its /64: one home or phone gets a whole /64, so counting
//   each address would let one client use millions of them.
export function clientIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;

  const [head = '', tail = ''] = ip.toLowerCase().split('::');
  const front = head ? head.split(':') : [];
  const back = ip.includes('::') ? (tail ? tail.split(':') : []) : [];
  const zeros = Array<string>(8 - front.length - back.length).fill('0');
  const groups = ip.includes('::') ? [...front, ...zeros, ...back] : front;

  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

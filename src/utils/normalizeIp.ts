/** Only these characters can write an IPv6 address without a zone, so none can end its URL host. */
const IPV6_CHARACTERS = /^[\d.:a-f]+$/i;

/**
 * The eight 16-bit groups of IPv6 address `ip`, written any way RFC 4291 §2.2 allows, or
 * `undefined` if it isn't one. The URL standard's IPv6 parser reads it, and its serializer writes
 * it back in lower-case hex with at most one `::`, which is all that's left to expand.
 */
function ipv6Groups(ip: string): readonly number[] | undefined {
  const host = IPV6_CHARACTERS.test(ip) ? URL.parse(`http://[${ip}]`)?.hostname : undefined;
  if (host === undefined) return undefined;
  const [high = '', low = ''] = host.slice(1, -1).split('::');
  const highGroups = high === '' ? [] : high.split(':');
  const lowGroups = low === '' ? [] : low.split(':');
  return [
    ...highGroups,
    ...Array.from({ length: 8 - highGroups.length - lowGroups.length }, () => '0'),
    ...lowGroups,
  ].map((group) => Number.parseInt(group, 16));
}

/**
 * The IPv4 address in the low 32 bits of `groups`, if they're an IPv4-mapped address
 * (`::ffff:0:0/96`) or an IPv4-compatible one (`::/96`), as RFC 4291 §2.5.5 defines them. `::` and
 * `::1` are IPv6's unspecified and loopback addresses (§2.5.2, §2.5.3), so they embed none.
 */
function embeddedIpv4(groups: readonly number[]): string | undefined {
  const high = groups
    .slice(0, 6)
    .map((group) => group.toString(16))
    .join(':');
  const [left = 0, right = 0] = groups.slice(6);
  const mapped = high === '0:0:0:0:0:ffff';
  const compatible = high === '0:0:0:0:0:0' && (left !== 0 || right > 1);
  if (!mapped && !compatible) return undefined;
  return [left >> 8, left & 0xff, right >> 8, right & 0xff].join('.');
}

/**
 * The key that groups a client's IP address with the others its host can use. An IPv6 address
 * collapses to its /64, so one host rotating addresses keeps one key. One that embeds an IPv4
 * address keys on it, as IPv4 does, so those clients don't share one /64. Anything else, IPv4
 * included, is its own key.
 */
export function normalizeIp(ip: string): string {
  const groups = ipv6Groups(ip);
  if (groups === undefined) return ip;
  const prefix = groups.slice(0, 4).map((group) => group.toString(16));
  return embeddedIpv4(groups) ?? `${prefix.join(':')}::/64`;
}

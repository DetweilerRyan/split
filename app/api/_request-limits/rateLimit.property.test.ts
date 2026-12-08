import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { normalizeIp } from './rateLimit';

/**
 * Calls for two keys, each some milliseconds after the one before, as a monotonic clock gives. So
 * few keys and gaps this short make a key reach its limit, and pass it, often.
 */
const calls = fc.array(fc.record({ key: fc.constantFrom('a', 'b'), after: fc.nat({ max: 10 }) }), {
  maxLength: 60,
});

/** An IPv6 address as eight 16-bit groups, with plenty of zeros to compress. */
const groups = fc.array(fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 0xffff })), {
  minLength: 8,
  maxLength: 8,
});

/**
 * The six high-order 16-bit groups of RFC 4291 §2.2's mixed form, `x:x:x:x:x:x:d.d.d.d`: any six,
 * or those of an IPv4-mapped or IPv4-compatible address (§2.5.5), `0:0:0:0:0:ffff` or all zeros.
 */
const highGroups = fc.oneof(
  groups.map((address) => address.slice(0, 6)),
  fc.constant([0, 0, 0, 0, 0, 0xffff]),
  fc.constant([0, 0, 0, 0, 0, 0]),
);

/** One way to write a group: in lower or upper case, padded with zeros to one to four digits. */
const groupForm = fc.record({ upper: fc.boolean(), digits: fc.integer({ min: 1, max: 4 }) });

/**
 * `address` written with `forms`, and with the zero groups from `start` up to but not including
 * `end` as `::`.
 */
function written(
  address: readonly number[],
  forms: readonly { readonly upper: boolean; readonly digits: number }[],
  zeros: readonly [number, number] | undefined,
) {
  const text = address.map((group, i) => {
    const form = forms[i] ?? { upper: false, digits: 1 };
    const hex = group.toString(16).padStart(form.digits, '0');
    return form.upper ? hex.toUpperCase() : hex;
  });
  if (zeros === undefined) return text.join(':');
  return `${text.slice(0, zeros[0]).join(':')}::${text.slice(zeros[1]).join(':')}`;
}

/**
 * Every range of consecutive zero groups in `address`, not only the longest, as its start and its
 * end, which is exclusive.
 */
function zeroRuns(address: readonly number[]) {
  const runs: [number, number][] = [];
  for (let start = 0; start < address.length; start++) {
    for (let end = start + 1; end <= address.length && address[end - 1] === 0; end++) {
      runs.push([start, end]);
    }
  }
  return runs;
}

/**
 * `address` written with `forms`, and, when `compress` holds and it has a run of zero groups, the
 * run `pick` chooses as `::`.
 */
function writtenAnyWay(
  address: readonly number[],
  forms: readonly { readonly upper: boolean; readonly digits: number }[],
  pick: number,
  compress: boolean,
) {
  const runs = zeroRuns(address);
  return written(
    address,
    forms,
    compress && runs.length > 0 ? runs[pick % runs.length] : undefined,
  );
}

describe('isRateLimited', () => {
  it('lets through each call that finds fewer than `limit` let through in the window before it', async () => {
    await fc.assert(
      fc.asyncProperty(
        calls,
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 20 }),
        async (sequence, limit, windowMs) => {
          // A fresh module, so no other run's keys are in it.
          vi.resetModules();
          const { isRateLimited } = await import('./rateLimit');
          const accepted = new Map<string, readonly number[]>();
          let now = 0;
          for (const { key, after } of sequence) {
            now += after;
            const earlier = accepted.get(key) ?? [];
            const inWindow = earlier.filter((time) => now - time < windowMs).length;

            expect(isRateLimited(key, limit, windowMs, now)).toBe(inWindow >= limit);
            if (inWindow < limit) accepted.set(key, [...earlier, now]);
          }
        },
      ),
    );
  });
});

describe('normalizeIp', () => {
  // This includes IPv4-mapped addresses written in hex, which share one /64; #252 is to key them on
  // their IPv4 address.
  it('keys an address of eight hex groups, in lower or upper case, padded or with `::`, on its first four', () => {
    fc.assert(
      fc.property(
        groups,
        fc.array(groupForm, { minLength: 8, maxLength: 8 }),
        fc.nat(),
        fc.boolean(),
        (address, forms, pick, compress) => {
          const prefix = address.slice(0, 4).map((group) => group.toString(16));

          expect(normalizeIp(writtenAnyWay(address, forms, pick, compress))).toBe(
            `${prefix.join(':')}::/64`,
          );
        },
      ),
    );
  });

  // Every mixed-notation address comes back unchanged today. #252 is to key an IPv4-mapped one on
  // its IPv4 address and other mixed-notation addresses on their /64. It leaves open what the
  // deprecated IPv4-compatible form, `::/96`, should give.
  it('leaves an IPv4 address alone, on its own or after any six IPv6 groups, in lower or upper case, padded or with `::`', () => {
    fc.assert(
      fc.property(
        fc.ipV4(),
        fc.option(
          fc.record({
            high: highGroups,
            forms: fc.array(groupForm, { minLength: 6, maxLength: 6 }),
            pick: fc.nat(),
            compress: fc.boolean(),
          }),
          { nil: undefined },
        ),
        (ip, ipv6) => {
          const head =
            ipv6 === undefined
              ? ''
              : writtenAnyWay(ipv6.high, ipv6.forms, ipv6.pick, ipv6.compress);
          // Groups that end in `::` already end in a separator.
          const separator = head === '' || head.endsWith('::') ? '' : ':';
          const address = `${head}${separator}${ip}`;

          expect(normalizeIp(address)).toBe(address);
        },
      ),
    );
  });
});

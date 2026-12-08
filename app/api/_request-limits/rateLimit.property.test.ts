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

/** The six high-order groups of an IPv4-compatible address, and of an IPv4-mapped one. */
const COMPATIBLE_HIGH: readonly number[] = [0, 0, 0, 0, 0, 0];
const MAPPED_HIGH: readonly number[] = [0, 0, 0, 0, 0, 0xffff];

/** Any six high-order groups, or those of either prefix. */
const anyHighGroups: fc.Arbitrary<readonly number[]> = fc.oneof(
  groups.map((address) => address.slice(0, 6)),
  fc.constantFrom(COMPATIBLE_HIGH, MAPPED_HIGH),
);

/**
 * The six high-order groups of an address outside `::ffff:0:0/96` and `::/96`: any six, or those
 * of either prefix, with one set to a value neither prefix has there, neither 0 nor `ffff`.
 */
const outsideHighGroups = fc
  .record({
    high: anyHighGroups,
    position: fc.integer({ min: 0, max: 5 }),
    value: fc.integer({ min: 1, max: 0xfffe }),
  })
  .map(({ high, position, value }) => high.map((group, i) => (i === position ? value : group)));

/**
 * A byte from `edges` three times in four, else any from `min` to 255. `edges` holds the values
 * the prefixes' boundaries turn on, which a uniform byte would rarely give: the lowest, past `::`
 * and `::1`, and 255, which makes a 16-bit half `ffff`.
 */
function boundaryByte(edges: fc.Arbitrary<number>, min: number) {
  return fc.oneof(
    { arbitrary: edges, weight: 3 },
    { arbitrary: fc.integer({ min, max: 255 }), weight: 1 },
  );
}

const byte = boundaryByte(fc.constantFrom(0, 1, 255), 0);
const nonZeroByte = boundaryByte(fc.constantFrom(1, 255), 1);
const byteOverOne = boundaryByte(fc.constantFrom(2, 255), 2);

/** The four bytes of any IPv4 address. */
const ipv4Bytes = fc.tuple(byte, byte, byte, byte);

/**
 * The bytes of the IPv4 addresses at the prefixes' boundaries: the lowest three, and each 16-bit
 * half at 0, 1 or `ffff` with the other at 0 or `ffff`.
 */
const EDGES = [
  [0, 0, 0, 0],
  [0, 0, 0, 1],
  [0, 0, 0, 2],
  [0, 0, 255, 255],
  [0, 1, 0, 0],
  [255, 255, 0, 0],
  [255, 255, 0, 1],
  [255, 255, 255, 255],
] as const;

/** The bytes of any IPv4 address, often one at the boundaries. */
const anyIpv4Bytes = fc.oneof(ipv4Bytes, fc.constantFrom(...EDGES));

/**
 * The bytes of any IPv4 address but 0.0.0.0 and 0.0.0.1, one case for each byte that can be its
 * first over zero: the last must then be over one. Often one at the boundaries.
 */
const ipv4BytesPastOne = fc.oneof(
  fc.tuple(nonZeroByte, byte, byte, byte),
  fc.tuple(fc.constant(0), nonZeroByte, byte, byte),
  fc.tuple(fc.constant(0), fc.constant(0), nonZeroByte, byte),
  fc.tuple(fc.constant(0), fc.constant(0), fc.constant(0), byteOverOne),
  fc.constantFrom(...EDGES.slice(2)),
);

/**
 * An address inside `::ffff:0:0/96` or `::/96`, as its six high-order groups and the bytes of its
 * low 32 bits, with the key it should get.
 */
const insidePrefixes = fc.oneof(
  // IPv4-mapped (RFC 4291 §2.5.5.2), with any IPv4 address.
  anyIpv4Bytes.map((bytes) => ({ high: MAPPED_HIGH, bytes, key: bytes.join('.') })),
  // IPv4-compatible (§2.5.5.1), which holds neither 0.0.0.0 nor 0.0.0.1.
  ipv4BytesPastOne.map((bytes) => ({ high: COMPATIBLE_HIGH, bytes, key: bytes.join('.') })),
  // `::` and `::1`, the unspecified and loopback addresses (§2.5.2, §2.5.3), embed no IPv4 address.
  fc
    .constantFrom([0, 0, 0, 0], [0, 0, 0, 1])
    .map((bytes) => ({ high: COMPATIBLE_HIGH, bytes, key: '0:0:0:0::/64' })),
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

/**
 * One way to write an address: its groups' forms, the run of zeros `pick` chooses as `::` when
 * `compress` holds, and its low 32 bits in hex or, in RFC 4291 §2.2's mixed form, as an IPv4
 * address.
 */
const writing = fc.record({
  forms: fc.array(groupForm, { minLength: 8, maxLength: 8 }),
  pick: fc.nat(),
  compress: fc.boolean(),
  low: fc.constantFrom('hex', 'dotted'),
});

/** The address of six high-order groups `high` and low 32 bits `bytes`, written as `how` says. */
function writtenWithLow(
  high: readonly number[],
  bytes: readonly number[],
  how: {
    readonly forms: readonly { readonly upper: boolean; readonly digits: number }[];
    readonly pick: number;
    readonly compress: boolean;
    readonly low: 'hex' | 'dotted';
  },
) {
  const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = bytes;
  if (how.low === 'hex') {
    return writtenAnyWay(
      [...high, b0 * 256 + b1, b2 * 256 + b3],
      how.forms,
      how.pick,
      how.compress,
    );
  }
  return writtenWithTail(high, how, bytes.join('.'));
}

/** Six high-order groups `high`, written as `how` says, then `tail` in place of the low 32 bits. */
function writtenWithTail(
  high: readonly number[],
  how: {
    readonly forms: readonly { readonly upper: boolean; readonly digits: number }[];
    readonly pick: number;
    readonly compress: boolean;
  },
  tail: string,
) {
  const head = writtenAnyWay(high, how.forms, how.pick, how.compress);
  // Groups that end in `::` already end in a separator.
  return `${head}${head.endsWith('::') ? '' : ':'}${tail}`;
}

/** The text of an IPv4 address with one of its bytes picked by `position` written as `byte`. */
function dottedWith(bytes: readonly number[], position: number, byte: string) {
  return bytes.map((each, i) => (i === position ? byte : String(each))).join('.');
}

/** Dotted text that isn't an IPv4 address: a byte with a leading zero, one over 255, or three bytes. */
const brokenIpv4 = fc.oneof(
  fc
    .tuple(ipv4Bytes, fc.integer({ min: 0, max: 3 }))
    .map(([bytes, position]) => dottedWith(bytes, position, `0${bytes[position] ?? 0}`)),
  fc
    .tuple(ipv4Bytes, fc.integer({ min: 0, max: 3 }), fc.integer({ min: 256, max: 999 }))
    .map(([bytes, position, over]) => dottedWith(bytes, position, String(over))),
  ipv4Bytes.map((bytes) => bytes.slice(0, 3).join('.')),
);

/** Any address, outside both prefixes or inside one, as its six high-order groups and low bytes. */
const addressParts: fc.Arbitrary<readonly [readonly number[], readonly number[]]> = fc.oneof(
  fc.tuple(outsideHighGroups, ipv4Bytes),
  insidePrefixes.map(({ high, bytes }) => [high, bytes] as const),
);

/** Any address, written any way `writing` allows. */
const anyAddress = fc
  .tuple(addressParts, writing)
  .map(([[high, bytes], how]) => writtenWithLow(high, bytes, how));

/**
 * Text of only hex digits, `.` and `:` that RFC 4291 §2.2, or the URL standard's IPv6 parser,
 * forbids: an address with one of its rules broken.
 */
const malformedAddress = fc.oneof(
  // More than eight groups.
  anyAddress.map((address) => `1:2:3:4:5:6:7:8:${address}`),
  // A lone `:` at the start or the end.
  anyAddress.map((address) => `:${address}`),
  anyAddress.map((address) => `${address}:`),
  // `::` after a whole address: a second `::`, or a ninth group.
  anyAddress.map((address) => `${address}::`),
  // A group of five hex digits, among the six high-order groups, written out in full.
  fc
    .tuple(addressParts, writing, fc.integer({ min: 0, max: 5 }))
    .map(([[high, bytes], how, position]) =>
      writtenWithLow(high, bytes, {
        ...how,
        compress: false,
        forms: how.forms.map((form, i) => (i === position ? { ...form, digits: 5 } : form)),
      }),
    ),
  // Fewer than eight groups, with no `::` to stand for the rest: one to five high-order groups gone.
  fc
    .tuple(addressParts, writing, fc.integer({ min: 1, max: 5 }))
    .map(([[high, bytes], how, drop]) =>
      writtenWithLow(high.slice(drop), bytes, { ...how, compress: false }),
    ),
  // Low 32 bits in dotted form that aren't an IPv4 address.
  fc
    .tuple(addressParts, writing, brokenIpv4)
    .map(([[high], how, tail]) => writtenWithTail(high, how, tail)),
);

/**
 * A character no IPv6 address without a zone holds: any code point but a hex digit, `.` or `:`.
 * It's often one a URL's parser strips or reads as more than a host, or a zone's `%`.
 */
const foreignCharacter = fc.oneof(
  fc.constantFrom('\t', '\n', '\r', ' ', '%', ']', '[', '@', '/', '?', '#'),
  fc
    .oneof(
      fc.integer({ min: 0, max: 0x2d }),
      fc.constant(0x2f),
      fc.integer({ min: 0x3b, max: 0x40 }),
      fc.integer({ min: 0x47, max: 0x60 }),
      fc.integer({ min: 0x67, max: 0x10ffff }),
    )
    .map((codePoint) => String.fromCodePoint(codePoint)),
);

/** `inserted` put into `address` at `at`, wrapped to its length. */
function insertedAt(address: string, inserted: string, at: number) {
  const position = at % (address.length + 1);
  return `${address.slice(0, position)}${inserted}${address.slice(position)}`;
}

/**
 * Text that holds at least one foreign character, in one of three ways:
 * - one to three of them anywhere in an address;
 * - a tab, line feed or carriage return anywhere in one, which a URL's parser strips;
 * - a whole address, then `]` and one of `/ ? # \`, or `]@[`, then another. These end a URL's host
 *   and let the rest of the URL parse.
 */
const textWithForeign = fc.oneof(
  fc
    .tuple(anyAddress, fc.array(foreignCharacter, { minLength: 1, maxLength: 3 }), fc.nat())
    .map(([address, characters, at]) => insertedAt(address, characters.join(''), at)),
  fc
    .tuple(anyAddress, fc.constantFrom('\t', '\n', '\r'), fc.nat())
    .map(([address, stripped, at]) => insertedAt(address, stripped, at)),
  fc
    .tuple(anyAddress, fc.constantFrom(']/', ']?', ']#', ']\\', ']@['), anyAddress)
    .map(([address, escape, rest]) => `${address}${escape}${rest}`),
);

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
  it('keys an IPv6 address outside `::ffff:0:0/96` and `::/96` on its first four groups, however it is written', () => {
    fc.assert(
      fc.property(outsideHighGroups, ipv4Bytes, writing, (high, bytes, how) => {
        const prefix = high.slice(0, 4).map((group) => group.toString(16));

        expect(normalizeIp(writtenWithLow(high, bytes, how))).toBe(`${prefix.join(':')}::/64`);
      }),
    );
  });

  it('keys an address inside `::ffff:0:0/96` or `::/96` on its IPv4 address, and `::` and `::1` on their /64, however it is written', () => {
    fc.assert(
      fc.property(insidePrefixes, writing, ({ high, bytes, key }, how) => {
        expect(normalizeIp(writtenWithLow(high, bytes, how))).toBe(key);
      }),
      // The boundary of `::/96` with `::` and `::1` is a narrow corner, and each run is cheap.
      { numRuns: 1000 },
    );
  });

  it('leaves text alone that holds a character no IPv6 address without a zone does', () => {
    fc.assert(
      fc.property(textWithForeign, (text) => {
        expect(normalizeIp(text)).toBe(text);
      }),
    );
  });

  it('leaves text of IPv6 characters alone that breaks a rule of how an address is written', () => {
    fc.assert(
      fc.property(malformedAddress, (text) => {
        expect(normalizeIp(text)).toBe(text);
      }),
    );
  });

  it('leaves an IPv4 address alone', () => {
    fc.assert(
      fc.property(fc.ipV4(), (ip) => {
        expect(normalizeIp(ip)).toBe(ip);
      }),
    );
  });
});

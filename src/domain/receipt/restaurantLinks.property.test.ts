import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseWebsiteLink, phoneSchema, websiteSchema } from './restaurantLinks';

/** A scheme written in any mix of cases, as a receipt might print it. */
function anyCase(scheme: string) {
  return fc
    .array(fc.boolean(), { minLength: scheme.length, maxLength: scheme.length })
    .map((upper) => [...scheme].map((c, i) => (upper[i] === true ? c.toUpperCase() : c)).join(''));
}

const webUrl = fc.webUrl({ validSchemes: ['http', 'https'], withQueryParameters: true });

/** What a receipt's website line might hold: websites, and the things that only look like one. */
const websiteLine = fc.oneof(
  fc.domain(),
  webUrl,
  fc.webUrl({ authoritySettings: { withUserInfo: true } }),
  fc.tuple(fc.emailAddress(), fc.constantFrom('', 'mailto:', 'https://')).map(([a, p]) => p + a),
  fc
    .tuple(fc.constantFrom('javascript:', 'ftp://', 'tel:', 'data:'), fc.string())
    .map(([s, r]) => s + r),
  fc.string(),
  // An IP address, which a receipt's website never is, in each form the URL parser reads, and digits
  // alone, which it reads as one (#219).
  fc.oneof(
    fc.ipV4(),
    fc.ipV4Extended(),
    fc.ipV6().map((ip) => `[${ip}]`),
    fc.nat().map(String),
  ),
  fc
    .tuple(fc.constantFrom('', 'http://', 'https://', '@'), fc.ipV4Extended(), fc.webPath())
    .map(([prefix, ip, path]) => prefix + ip + path),
);

/**
 * Whether `hostname`, as a URL gives it, names an IPv4 address, by the URL standard's own test: it
 * ends in a number. An IPv6 host has no dot, which the property checks first.
 */
function namesIpv4Address(hostname: string): boolean {
  return /^\d+$/.test(hostname.split('.').at(-1) ?? '');
}

/**
 * A domain that only looks like an IP address, which must still link: labels of digits, or of
 * letters outside ASCII, before a name of letters, as `123.com`, `1e3.com` and `café.com` are.
 */
const numberLikeDomain = fc
  .tuple(
    fc.array(
      fc.oneof(
        fc.nat().map(String),
        fc.stringMatching(/^\d{1,3}e\d{1,3}$/),
        fc.constantFrom('café', 'pizzería', 'ресторан'),
      ),
      { minLength: 1, maxLength: 3 },
    ),
    fc.constantFrom('com', 'hr', 'it', 'restaurant'),
  )
  .map(([labels, tld]) => [...labels, tld].join('.'));

describe('parseWebsiteLink', () => {
  it('only ever links a web address on a named host, never an IP address, with no credentials in it', () => {
    fc.assert(
      fc.property(websiteLine, (website) => {
        const href = parseWebsiteLink(website);
        if (href === null) return;
        const url = new URL(href);
        expect(url.href).toBe(href);
        expect(['http:', 'https:']).toContain(url.protocol);
        expect(url.hostname).toContain('.');
        expect(namesIpv4Address(url.hostname)).toBe(false);
        expect(url.username).toBe('');
        expect(url.password).toBe('');
      }),
      { numRuns: 500 },
    );
  });

  it('links a bare domain to that domain over https, even one that looks like a number', () => {
    fc.assert(
      fc.property(fc.oneof(fc.domain(), numberLikeDomain), (domain) => {
        const url = new URL(parseWebsiteLink(domain)!);
        expect(url.protocol).toBe('https:');
        expect(url.hostname).toBe(new URL(`http://${domain}`).hostname);
      }),
    );
  });

  it('links an http or https URL as written, whatever case its scheme is in', () => {
    const written = webUrl.chain((url) => {
      const scheme = url.slice(0, url.indexOf(':'));
      return anyCase(scheme).map((cased) => ({ url, written: cased + url.slice(scheme.length) }));
    });
    fc.assert(
      fc.property(written, ({ url, written }) => {
        expect(parseWebsiteLink(written)).toBe(new URL(url).href);
      }),
    );
  });
});

/** White space a receipt's line, or a person typing it, might leave around it. */
const space = fc.constantFrom('', ' ', '\t', '\n  ', '\u00a0');

/** A line with white space around it, as it might be stored or typed. */
function padded(line: fc.Arbitrary<string>) {
  return fc.tuple(space, line, space).map(([before, text, after]) => `${before}${text}${after}`);
}

describe('websiteSchema', () => {
  // An agreement check: it works out its answer through parseWebsiteLink, as the codec does. The
  // example tests in restaurantLinks.test.ts pin the answers themselves.
  it('agrees with parseWebsiteLink on the link of a website line, trimmed', () => {
    const website = fc.oneof(fc.domain(), webUrl);
    fc.assert(
      fc.property(padded(website), (line) => {
        const decoded = websiteSchema.decode(line);
        expect({ text: decoded.text, href: decoded.href }).toStrictEqual({
          text: line.trim(),
          href: parseWebsiteLink(line.trim()),
        });
      }),
    );
  });

  it('decodes what it encodes as the same website', () => {
    fc.assert(
      fc.property(padded(fc.oneof(fc.domain(), webUrl)), (line) => {
        const website = websiteSchema.decode(line);
        const again = websiteSchema.decode(websiteSchema.encode(website));
        expect({ text: again.text, href: again.href }).toStrictEqual({
          text: website.text,
          href: website.href,
        });
      }),
    );
  });

  // An agreement check, as above.
  it('agrees with parseWebsiteLink on which lines decode, once trimmed', () => {
    fc.assert(
      fc.property(padded(websiteLine), (line) => {
        const decoded = websiteSchema.safeDecode(line);
        expect(decoded.success).toBe(parseWebsiteLink(line.trim()) !== null);
      }),
    );
  });
});

/** The characters a phone line holds besides its numerals. */
const notANumeral = fc.constantFrom(' ', '+', '-', '(', ')', '.', '/', 'T', 'e', 'l', ':');

/** A phone line with at least one numeral, as a receipt might print it. */
const phoneLine = fc
  .tuple(
    fc.string({ unit: notANumeral }),
    fc.integer({ min: 0, max: 9 }),
    fc.string({ unit: fc.oneof(notANumeral, fc.integer({ min: 0, max: 9 }).map(String)) }),
  )
  .map(([before, numeral, rest]) => `${before}${numeral}${rest}`);

describe('phoneSchema', () => {
  it('decodes a line with a numeral as its trimmed text', () => {
    fc.assert(
      fc.property(padded(phoneLine), (line) => {
        expect(phoneSchema.decode(line)).toBe(line.trim());
      }),
    );
  });

  it('decodes what it encodes as the same number', () => {
    fc.assert(
      fc.property(padded(phoneLine), (line) => {
        const phone = phoneSchema.decode(line);
        expect(phoneSchema.decode(phoneSchema.encode(phone))).toBe(phone);
      }),
    );
  });

  it('refuses a line with no numeral to dial', () => {
    fc.assert(
      fc.property(padded(fc.string({ unit: notANumeral })), (line) => {
        expect(phoneSchema.safeDecode(line).success).toBe(false);
      }),
    );
  });
});

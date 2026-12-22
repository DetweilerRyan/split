import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { linkHrefSchema } from './linkHref';

const FOLLOWED = ['http:', 'https:', 'tel:'];

/** A scheme a link mustn't have, some of which start like one it may, or hold one. */
const otherScheme = fc.constantFrom(
  'javascript',
  'data',
  'vbscript',
  'file',
  'ftp',
  'mailto',
  'blob',
  'ws',
  'telnet',
  'tels',
  'httpx',
  'view-source',
);

/** `text` with each letter in either case, as a URL's scheme and host may be written. */
function inAnyCase(text: string) {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((upper) => [...text].map((c, i) => (upper[i] === true ? c.toUpperCase() : c)).join(''));
}

/** What a browser's parser drops from the ends of an address, and from inside one. */
const dropped = fc.constantFrom(' ', '\t', '\n', '\r', '\u0000', '\u001f');

const webAddress = fc.webUrl({
  validSchemes: ['http', 'https'],
  withQueryParameters: true,
  withFragments: true,
});

/** A number to dial, as `tel:` takes it. */
const phoneAddress = fc.stringMatching(/^\+?\d{1,15}$/).map((digits) => `tel:${digits}`);

/** What may follow `tel:`, which a browser's parser leaves as written: a number, or anything. */
const afterTel = fc.oneof(fc.string(), fc.stringMatching(/^[\d+ ().;=<>"/-]{1,12}$/));

/** An address a person can follow, written as a browser's parser writes it. */
const followed = fc.oneof(webAddress, phoneAddress).map((address) => new URL(address).href);

/** An address under a scheme a link mustn't have, dressed to pass for one it may. */
const underAnotherScheme = fc
  .tuple(
    otherScheme.chain(inAnyCase),
    fc.constantFrom(':', '://'),
    // What follows may name a scheme a link may have, which mustn't count.
    fc.oneof(
      fc.string(),
      followed,
      fc.constantFrom("alert('http:')", 'https://a.example/', 'tel:1'),
    ),
    fc.array(dropped, { maxLength: 2 }).map((ends) => ends.join('')),
  )
  .map(([scheme, colon, rest, before]) => `${before}${scheme}${colon}${rest}`);

/** Anything a link's text might be: addresses of every kind, their look-alikes, and plain text. */
const anyText = fc.oneof(
  followed,
  underAnotherScheme,
  fc.string({ unit: 'binary' }),
  fc.webUrl({ authoritySettings: { withUserInfo: true, withPort: true } }),
  fc.domain(),
  fc
    .tuple(fc.constantFrom(...FOLLOWED, 'HTTPS:', 'Tel:'), fc.string())
    .map(([s, rest]) => s + rest),
  afterTel.map((rest) => `tel:${rest}`),
);

describe('linkHrefSchema', () => {
  it('takes only text a browser reads as an address a person can follow, and reads back the same', () => {
    fc.assert(
      fc.property(anyText, (text) => {
        const taken = linkHrefSchema.safeParse(text);
        if (!taken.success) return;
        const url = new URL(taken.data);
        expect(FOLLOWED).toContain(url.protocol);
        expect(url.href).toBe(text);
        expect([url.username, url.password]).toStrictEqual(['', '']);
        // No space, quote or angle bracket, which would end an attribute or start a tag in HTML
        // written by hand. A browser escapes each in an http address, and leaves it in a tel one.
        expect(text).toMatch(/^[\u0021-\u007e]+$/);
        expect(text).not.toMatch(/["<>]/);
      }),
    );
  });

  it('takes every http, https or tel address as a browser writes it', () => {
    fc.assert(
      fc.property(followed, (href) => {
        expect(linkHrefSchema.parse(href)).toBe(href);
      }),
    );
  });

  it('refuses an address under any other scheme, however it’s dressed', () => {
    fc.assert(
      fc.property(underAnotherScheme, (text) => {
        expect(linkHrefSchema.safeParse(text).success).toBe(false);
      }),
    );
  });

  it('refuses an address with a user name or a password, which can pass for another site', () => {
    const word = fc.stringMatching(/^[a-z0-9]{1,8}$/);
    // A user name, a password, or both.
    const named = fc.oneof(
      fc.record({ name: word, password: fc.constant('') }),
      fc.record({ name: fc.constant(''), password: word }),
      fc.record({ name: word, password: word }),
    );
    const withName = fc.tuple(webAddress, named).map(([address, { name, password }]) => {
      const url = new URL(address);
      url.username = name;
      url.password = password;
      return url.href;
    });
    fc.assert(
      fc.property(withName, (href) => {
        expect(linkHrefSchema.safeParse(href).success).toBe(false);
      }),
    );
  });

  it('takes a tel address only when all that follows is digits and plus signs', () => {
    fc.assert(
      fc.property(afterTel, (rest) => {
        const dials = /^[\d+]+$/.test(rest);
        expect(linkHrefSchema.safeParse(`tel:${rest}`).success).toBe(dials);
      }),
    );
  });

  it('refuses an address a browser would write another way, though it opens the same page', () => {
    const rewritten = fc.oneof(
      // Space or a control character at either end, which the parser drops.
      fc.tuple(followed, dropped, fc.boolean()).map(([href, extra, first]) => ({
        href,
        text: first ? extra + href : href + extra,
      })),
      // The scheme in another case, which the parser lowers.
      fc.tuple(webAddress, fc.constantFrom('HTTP', 'Http', 'hTTp')).map(([address, scheme]) => {
        const { href } = new URL(address);
        return {
          href,
          text: scheme + href.slice(href.indexOf(':') - (href.startsWith('https') ? 1 : 0)),
        };
      }),
      // A tab or a newline inside, which the parser drops.
      fc.tuple(webAddress, fc.constantFrom('\t', '\n', '\r')).map(([address, extra]) => {
        const { href } = new URL(address);
        return { href, text: `${href.slice(0, 9)}${extra}${href.slice(9)}` };
      }),
    );
    fc.assert(
      fc.property(rewritten, ({ href, text }) => {
        // Each is one the parser reads as `href`, which is taken, and writes differently.
        expect(new URL(text).href).toBe(href);
        expect(linkHrefSchema.safeParse(text).success).toBe(false);
      }),
    );
  });
});

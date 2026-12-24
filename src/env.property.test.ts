import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { mcpServerUrl, parsePublicEnv, serverEnv, throwawayDistDir } from './env';

/** Whitespace a setting may carry around its value, which reading it trims. */
const padding = fc.string({ unit: fc.constantFrom(' ', '\t', '\n') });

/** Letters a URL's scheme may start with, none of them the `h` of `http`. */
const schemeStart = fc.string({ unit: fc.constantFrom(...'aZx'), minLength: 1 });
/** A character a scheme may hold after its first letter, but no `s`, which turns `http` into `https`. */
const schemeCharacter = fc.constantFrom(...'aZ0+-.');
/** What may follow `http` or `https` in the scheme: any of those characters, or none. */
const schemeRest = fc.string({ unit: schemeCharacter });
/** A URL whose scheme only holds `http` or `https`, with more before or after it. */
const lookAlikeUrl = fc
  .tuple(
    fc.oneof(
      fc.tuple(schemeStart, schemeRest),
      fc.tuple(fc.constant(''), fc.string({ unit: schemeCharacter, minLength: 1 })),
    ),
    fc.constantFrom('http', 'https'),
  )
  .map(([[before, after], scheme]) => `${before}${scheme}${after}://127.0.0.1:3210`);

/** A key of the form `node scripts/room-pass-keys.ts` prints. */
const key = { kty: 'EC', crv: 'P-256', kid: 'k', x: 'x', y: 'y', d: 'd' };

describe('parsePublicEnv', () => {
  it('refuses a Convex deployment whose scheme only holds http or https, with more before or after it', () => {
    fc.assert(
      fc.property(lookAlikeUrl, (url) => {
        expect(() => parsePublicEnv({ NEXT_PUBLIC_CONVEX_URL: url })).toThrow(
          'NEXT_PUBLIC_CONVEX_URL must be the http:// or https:// URL of a Convex deployment',
        );
      }),
    );
  });

  it('reads the Convex deployment on any host, padded or not, as it is written', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('http', 'https'),
        fc.domain(),
        fc.option(fc.integer({ min: 1, max: 65_535 }), { nil: undefined }),
        padding,
        padding,
        (scheme, host, port, before, after) => {
          const url = `${scheme}://${host}${port === undefined ? '' : `:${String(port)}`}`;
          expect(
            parsePublicEnv({ NEXT_PUBLIC_CONVEX_URL: `${before}${url}${after}` }),
          ).toHaveProperty('convexUrl', url);
        },
      ),
    );
  });
});

describe('serverEnv', () => {
  /** The whole error for a key that isn't one, which holds nothing of the key. */
  const KEY_REFUSED = new Error(
    'Some environment variables are malformed:\n' +
      '- ROOM_PASS_PRIVATE_KEY must be the private key `node scripts/room-pass-keys.ts` prints.',
  );
  /** A field of the key, and a value it can't have: left out, blank, or not text. */
  const brokenField = fc.record({
    field: fc.constantFrom(...Object.keys(key)),
    value: fc.constantFrom(undefined, '', 0, null),
  });
  /** Text that isn't a key: any text, any JSON, or a key with one field broken. */
  const notAKey = fc.oneof(
    fc.string(),
    fc.json(),
    brokenField.map(({ field, value }) => JSON.stringify({ ...key, [field]: value })),
  );

  it('refuses a Convex deployment whose scheme only holds http or https, with more before or after it', () => {
    fc.assert(
      fc.property(lookAlikeUrl, (url) => {
        expect(() =>
          serverEnv({ ROOM_PASS_PRIVATE_KEY: JSON.stringify(key), NEXT_PUBLIC_CONVEX_URL: url }),
        ).toThrow(
          'NEXT_PUBLIC_CONVEX_URL must be the http:// or https:// URL of a Convex deployment',
        );
      }),
    );
  });

  it("gives the same error for anything that isn't a key, so it shows none of the key's value", () => {
    fc.assert(
      fc.property(notAKey, padding, padding, (text, before, after) => {
        expect(() =>
          serverEnv({
            ROOM_PASS_PRIVATE_KEY: `${before}${text}${after}`,
            NEXT_PUBLIC_CONVEX_URL: 'http://127.0.0.1:3210',
          }),
        ).toThrow(KEY_REFUSED);
      }),
    );
  });
});

describe('mcpServerUrl', () => {
  it('gives the MCP server on any host Vercel could set, padded or not, over https', () => {
    fc.assert(
      fc.property(fc.domain(), padding, padding, (host, before, after) => {
        const url = new URL(
          mcpServerUrl({ VERCEL_PROJECT_PRODUCTION_URL: `${before}${host}${after}` }),
        );

        expect(url.protocol).toBe('https:');
        expect(url.hostname).toBe(host);
        expect(url.pathname).toBe('/api/mcp');
      }),
    );
  });
});

describe('throwawayDistDir', () => {
  /** The prefix of the entry imports check's own folders, the only ones it accepts (#318). */
  const PREFIX = '.next-entry-imports-';
  /** A character the name may hold after the prefix. */
  const suffixCharacter = fc.constantFrom(...'aZ09_-');
  /** What may follow the prefix: one of those characters or more. */
  const suffix = fc.string({ unit: suffixCharacter, minLength: 1 });
  /** Any character a path may hold: those, a dot, and either separator. */
  const pathCharacter = fc.constantFrom(...'aZ09_-./\\');
  const REFUSED = 'THROWAWAY_DIST_DIR must name a folder';

  it('gives any folder with the prefix, padded or not, as it is written', () => {
    fc.assert(
      fc.property(suffix, padding, padding, (rest, before, after) => {
        const folder = `${PREFIX}${rest}`;
        expect(throwawayDistDir({ THROWAWAY_DIST_DIR: `${before}${folder}${after}` })).toBe(folder);
      }),
    );
  });

  it('refuses a name without the whole prefix, such as src, so Next empties no other folder', () => {
    fc.assert(
      fc.property(
        // Some of the prefix, cut short, then a character it doesn't have there, then anything.
        fc.nat({ max: PREFIX.length - 1 }),
        fc.constantFrom('Z', '/', '\\'),
        fc.string({ unit: pathCharacter }),
        (kept, other, rest) => {
          expect(() =>
            throwawayDistDir({ THROWAWAY_DIST_DIR: `${PREFIX.slice(0, kept)}${other}${rest}` }),
          ).toThrow(REFUSED);
        },
      ),
    );
  });

  it('refuses the prefix after anything else, such as another folder, so the folder stays at the root', () => {
    fc.assert(
      fc.property(fc.string({ unit: pathCharacter, minLength: 1 }), suffix, (before, rest) => {
        expect(() => throwawayDistDir({ THROWAWAY_DIST_DIR: `${before}${PREFIX}${rest}` })).toThrow(
          REFUSED,
        );
      }),
    );
  });

  it('refuses the prefix with another character in place of its dot', () => {
    fc.assert(
      fc.property(fc.constantFrom(...'aZ09_-/\\'), suffix, (other, rest) => {
        expect(() =>
          throwawayDistDir({ THROWAWAY_DIST_DIR: `${other}${PREFIX.slice(1)}${rest}` }),
        ).toThrow(REFUSED);
      }),
    );
  });

  it('refuses a separator or a dot anywhere after the prefix, so the folder stays at the root', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: suffixCharacter }),
        fc.constantFrom('/', '\\', '.'),
        fc.string({ unit: pathCharacter }),
        (before, separator, after) => {
          expect(() =>
            throwawayDistDir({ THROWAWAY_DIST_DIR: `${PREFIX}${before}${separator}${after}` }),
          ).toThrow(REFUSED);
        },
      ),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mcpServerUrl, parsePublicEnv, serverEnv, throwawayDistDir } from './env';

/** Whitespace a setting may carry around its value, which reading it trims. */
const padding = fc.string({ unit: fc.constantFrom(' ', '\t', '\n') });

describe('parsePublicEnv', () => {
  /** Letters a URL's scheme may start with, none of them the `h` of `http`. */
  const schemeStart = fc.string({ unit: fc.constantFrom(...'aZx'), minLength: 1 });
  /** A character a scheme may hold after its first letter, but no `s`, which turns `http` into `https`. */
  const schemeCharacter = fc.constantFrom(...'aZ0+-.');
  /** What may follow `http` or `https` in the scheme: any of those characters, or none. */
  const schemeRest = fc.string({ unit: schemeCharacter });

  it('refuses a server whose scheme only holds http or https, with more before or after it', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.tuple(schemeStart, schemeRest),
          fc.tuple(fc.constant(''), fc.string({ unit: schemeCharacter, minLength: 1 })),
        ),
        fc.constantFrom('http', 'https'),
        ([before, after], scheme) => {
          expect(() =>
            parsePublicEnv({
              NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: `${before}${scheme}${after}://localhost:1153`,
            }),
          ).toThrow('NEXT_PUBLIC_LIVEBLOCKS_BASE_URL must be an http:// or https:// URL');
        },
      ),
    );
  });
});

describe('serverEnv', () => {
  /** A character a key may hold, other than the `s` a key starts with. */
  const keyCharacter = fc.constantFrom(...'aZ09_-');

  it('refuses a secret key with anything before sk_', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: keyCharacter, minLength: 1 }),
        fc.string({ unit: keyCharacter, minLength: 1 }),
        (before, rest) => {
          expect(() => serverEnv({ LIVEBLOCKS_SECRET_KEY: `${before}sk_${rest}` })).toThrow(
            'LIVEBLOCKS_SECRET_KEY must be a Liveblocks secret key',
          );
        },
      ),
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

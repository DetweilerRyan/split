import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mcpServerUrl, throwawayDistDir } from './env';

/** Whitespace a setting may carry around its value, which reading it trims. */
const padding = fc.string({ unit: fc.constantFrom(' ', '\t', '\n') });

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

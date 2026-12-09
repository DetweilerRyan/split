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
  /** A character a folder's name may hold. */
  const nameCharacter = fc.constantFrom(...'aZ09_-.');
  /** A folder's name: any of those characters, with at least one that isn't a dot. */
  const folderName = fc
    .tuple(
      fc.string({ unit: fc.constant('.') }),
      fc.constantFrom(...'aZ09_-'),
      fc.string({ unit: nameCharacter }),
    )
    .map((parts) => parts.join(''));

  it("gives any folder's name, padded or not, as it's written", () => {
    fc.assert(
      fc.property(folderName, padding, padding, (folder, before, after) => {
        expect(throwawayDistDir({ THROWAWAY_DIST_DIR: `${before}${folder}${after}` })).toBe(folder);
      }),
    );
  });

  it('refuses a path with a separator anywhere in it, so the folder stays at the root', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: nameCharacter }),
        fc.constantFrom('/', '\\'),
        fc.string({ unit: nameCharacter }),
        (before, separator, after) => {
          expect(() =>
            throwawayDistDir({ THROWAWAY_DIST_DIR: `${before}${separator}${after}` }),
          ).toThrow('THROWAWAY_DIST_DIR must be a folder');
        },
      ),
    );
  });
});

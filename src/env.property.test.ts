import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseMcpServerUrl } from './env';

/** Whitespace a setting may carry around its value, which reading it trims. */
const padding = fc.string({ unit: fc.constantFrom(' ', '\t', '\n') });

describe('parseMcpServerUrl', () => {
  it('gives the MCP server on any host Vercel could set, padded or not, over https', () => {
    fc.assert(
      fc.property(fc.domain(), padding, padding, (host, before, after) => {
        const url = new URL(
          parseMcpServerUrl({ VERCEL_PROJECT_PRODUCTION_URL: `${before}${host}${after}` }),
        );

        expect(url.protocol).toBe('https:');
        expect(url.hostname).toBe(host);
        expect(url.pathname).toBe('/api/mcp');
      }),
    );
  });
});

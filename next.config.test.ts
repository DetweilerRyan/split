import { describe, expect, it } from 'vitest';

import { nextConfig } from './next.config';

const CONVEX_URL = 'NEXT_PUBLIC_CONVEX_URL';
const PASS_KEY = 'ROOM_PASS_PRIVATE_KEY';
const PRODUCTION_HOST = 'VERCEL_PROJECT_PRODUCTION_URL';

/** A key of the form `node scripts/room-pass-keys.ts` prints. */
const keyText = JSON.stringify({ kty: 'EC', crv: 'P-256', kid: 'k', x: 'x', y: 'y', d: 'd' });

/** What a Vercel build needs, all well formed. */
const deployed = {
  [PASS_KEY]: keyText,
  [CONVEX_URL]: 'https://happy-animal-123.convex.cloud',
  [PRODUCTION_HOST]: 'split.detweiler.me',
};

describe('next.config.ts', () => {
  it('checks the environment, so a malformed value fails the build (#183)', () => {
    expect(() => nextConfig({ [CONVEX_URL]: '127.0.0.1:3210' })).toThrow(
      `- ${CONVEX_URL} must be the http:// or https:// URL of a Convex deployment`,
    );
  });

  it.each(['production', 'preview'])(
    'fails a Vercel %s build with no key to sign room passes with, since it could not open rooms (#243)',
    (deployment) => {
      expect(() => nextConfig({ ...deployed, VERCEL_ENV: deployment, [PASS_KEY]: '' })).toThrow(
        `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n- ${PASS_KEY} must be the private key`,
      );
    },
  );

  it.each(['production', 'preview'])(
    'fails a Vercel %s build with no Convex deployment, since it could not make rooms',
    (deployment) => {
      expect(() => nextConfig({ ...deployed, VERCEL_ENV: deployment, [CONVEX_URL]: '' })).toThrow(
        `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n- ${CONVEX_URL} must be the http:// or https:// URL of a Convex deployment`,
      );
    },
  );

  it.each(['production', 'preview'])(
    "fails a Vercel %s build with no production host, so the home page can't show localhost (#283)",
    (deployment) => {
      expect(() =>
        nextConfig({ ...deployed, VERCEL_ENV: deployment, [PRODUCTION_HOST]: '' }),
      ).toThrow(
        `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n- ${PRODUCTION_HOST} must be set: Vercel sets it on production and preview builds.`,
      );
    },
  );

  it('names a missing key, a missing Convex deployment and a missing production host', () => {
    expect(() =>
      nextConfig({
        VERCEL_ENV: 'production',
        [PASS_KEY]: '',
        [CONVEX_URL]: '',
        [PRODUCTION_HOST]: '',
      }),
    ).toThrow(
      new RegExp(
        `- ${PASS_KEY} must be .*\\n- ${CONVEX_URL} must be .*\\n- ${PRODUCTION_HOST} must be set`,
      ),
    );
  });

  it('fails a Vercel build with a malformed key', () => {
    expect(() =>
      nextConfig({ ...deployed, VERCEL_ENV: 'production', [PASS_KEY]: 'sk_prod_123' }),
    ).toThrow(`- ${PASS_KEY} must be the private key`);
  });

  it('gives the config on a Vercel build with a key, a Convex deployment and a production host', () => {
    expect(nextConfig({ ...deployed, VERCEL_ENV: 'preview' })).toHaveProperty('agentRules', false);
  });

  it.each([undefined, 'development'])(
    "gives the config with no key, Convex deployment or production host when it isn't a Vercel deploy (VERCEL_ENV %s), as in CI",
    (deployment) => {
      expect(
        nextConfig({
          VERCEL_ENV: deployment,
          [PASS_KEY]: '',
          [CONVEX_URL]: '',
          [PRODUCTION_HOST]: '',
        }),
      ).toHaveProperty('agentRules', false);
    },
  );

  it('builds into a throwaway folder, keeping no cache, when THROWAWAY_DIST_DIR names one (#315)', () => {
    expect(nextConfig({ THROWAWAY_DIST_DIR: '.next-entry-imports-a1b2c3' })).toMatchObject({
      distDir: '.next-entry-imports-a1b2c3',
      experimental: { turbopackFileSystemCacheForBuild: false },
    });
  });

  it("builds into Next's own .next, with its cache, when THROWAWAY_DIST_DIR is unset", () => {
    const config = nextConfig({});
    expect(config).not.toHaveProperty('distDir');
    expect(config).not.toHaveProperty('experimental');
  });

  it('gives the config when the environment is well formed', () => {
    expect(nextConfig({ [CONVEX_URL]: 'http://127.0.0.1:3210' })).toHaveProperty(
      'agentRules',
      false,
    );
  });
});

import { describe, expect, it } from 'vitest';

import { nextConfig } from './next.config';

const BASE_URL = 'NEXT_PUBLIC_LIVEBLOCKS_BASE_URL';
const CONVEX_URL = 'NEXT_PUBLIC_CONVEX_URL';
const PRODUCTION_HOST = 'VERCEL_PROJECT_PRODUCTION_URL';
describe('next.config.ts', () => {
  it('checks the environment, so a malformed value fails the build (#183)', () => {
    expect(() => nextConfig({ [BASE_URL]: 'localhost:1153' })).toThrow(
      `- ${BASE_URL} must be an http:// or https:// URL`,
    );
  });

  it.each(['production', 'preview'])(
    'fails a Vercel %s build with no data service URL, since it could not open rooms (#243)',
    (deployment) => {
      expect(() =>
        nextConfig({
          VERCEL_ENV: deployment,
          [CONVEX_URL]: '',
          [PRODUCTION_HOST]: 'split.detweiler.me',
        }),
      ).toThrow(
        `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n- ${CONVEX_URL} must be the data service's URL`,
      );
    },
  );

  it.each(['production', 'preview'])(
    "fails a Vercel %s build with no production host, so the home page can't show localhost (#283)",
    (deployment) => {
      expect(() =>
        nextConfig({
          VERCEL_ENV: deployment,
          [CONVEX_URL]: 'https://happy-otter-123.convex.cloud',
          [PRODUCTION_HOST]: '',
        }),
      ).toThrow(
        `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n- ${PRODUCTION_HOST} must be set: Vercel sets it on production and preview builds.`,
      );
    },
  );

  it('names both a missing data service URL and a missing production host', () => {
    expect(() =>
      nextConfig({ VERCEL_ENV: 'production', [CONVEX_URL]: '', [PRODUCTION_HOST]: '' }),
    ).toThrow(new RegExp(`- ${CONVEX_URL} must be .*\\n- ${PRODUCTION_HOST} must be set`));
  });

  it('fails a Vercel build with a malformed data service URL', () => {
    expect(() =>
      nextConfig({ VERCEL_ENV: 'production', [CONVEX_URL]: 'happy-otter-123.convex.cloud' }),
    ).toThrow(`- ${CONVEX_URL} must be the data service's URL`);
  });

  it('gives the config on a Vercel build with a data service URL and a production host', () => {
    expect(
      nextConfig({
        VERCEL_ENV: 'preview',
        [CONVEX_URL]: 'https://happy-otter-123.convex.cloud',
        [PRODUCTION_HOST]: 'split.detweiler.me',
      }),
    ).toHaveProperty('agentRules', false);
  });

  it.each([undefined, 'development'])(
    "gives the config with no data service URL or production host when it isn't a Vercel deploy (VERCEL_ENV %s), as in CI",
    (deployment) => {
      expect(
        nextConfig({ VERCEL_ENV: deployment, [CONVEX_URL]: '', [PRODUCTION_HOST]: '' }),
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
    expect(nextConfig({ [BASE_URL]: 'http://localhost:1153' })).toHaveProperty('agentRules', false);
  });
});

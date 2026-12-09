import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE_URL = 'NEXT_PUBLIC_LIVEBLOCKS_BASE_URL';
const SECRET_KEY = 'LIVEBLOCKS_SECRET_KEY';
const PRODUCTION_HOST = 'VERCEL_PROJECT_PRODUCTION_URL';
describe('next.config.ts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('checks the environment when it loads, so a malformed value fails the build (#183)', async () => {
    vi.stubEnv(BASE_URL, 'localhost:1153');
    vi.resetModules();
    await expect(import('./next.config')).rejects.toThrow(
      `- ${BASE_URL} must be an http:// or https:// URL`,
    );
  });

  it.each(['production', 'preview'])(
    'fails a Vercel %s build with no secret key, since it could not open rooms (#243)',
    async (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      vi.stubEnv(SECRET_KEY, '');
      vi.stubEnv(PRODUCTION_HOST, 'split.detweiler.me');
      vi.resetModules();
      await expect(import('./next.config')).rejects.toThrow(
        `A Vercel ${deployment} build needs its environment. Some environment variables are malformed:\n- ${SECRET_KEY} must be a Liveblocks secret key`,
      );
    },
  );

  it.each(['production', 'preview'])(
    "fails a Vercel %s build with no production host, so the home page can't show localhost (#283)",
    async (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      vi.stubEnv(SECRET_KEY, 'sk_dev_123');
      vi.stubEnv(PRODUCTION_HOST, '');
      vi.resetModules();
      await expect(import('./next.config')).rejects.toThrow(
        `A Vercel ${deployment} build needs its environment. Some environment variables are malformed:\n- ${PRODUCTION_HOST} must be set: Vercel sets it on production and preview builds, when the project's settings expose its system environment variables.`,
      );
    },
  );

  it('names both a missing secret key and a missing production host', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv(SECRET_KEY, '');
    vi.stubEnv(PRODUCTION_HOST, '');
    vi.resetModules();
    await expect(import('./next.config')).rejects.toThrow(
      new RegExp(`- ${SECRET_KEY} must be .*\\n- ${PRODUCTION_HOST} must be set`),
    );
  });

  it('fails a Vercel build with a malformed secret key', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv(SECRET_KEY, 'pk_prod_123');
    vi.resetModules();
    await expect(import('./next.config')).rejects.toThrow(
      `- ${SECRET_KEY} must be a Liveblocks secret key`,
    );
  });

  it('loads on a Vercel build with a secret key and a production host', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv(SECRET_KEY, 'sk_dev_123');
    vi.stubEnv(PRODUCTION_HOST, 'split.detweiler.me');
    vi.resetModules();
    await expect(import('./next.config')).resolves.toHaveProperty('default');
  });

  it.each([undefined, 'development'])(
    "loads with no secret key or production host when it isn't a Vercel deploy (VERCEL_ENV %s), as in CI",
    async (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      vi.stubEnv(SECRET_KEY, '');
      vi.stubEnv(PRODUCTION_HOST, '');
      vi.resetModules();
      await expect(import('./next.config')).resolves.toHaveProperty('default');
    },
  );

  it('loads when the environment is well formed', async () => {
    vi.stubEnv(BASE_URL, 'http://localhost:1153');
    vi.resetModules();
    await expect(import('./next.config')).resolves.toHaveProperty('default');
  });
});

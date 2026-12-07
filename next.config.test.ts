import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE_URL = 'NEXT_PUBLIC_LIVEBLOCKS_BASE_URL';
const SECRET_KEY = 'LIVEBLOCKS_SECRET_KEY';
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
      vi.resetModules();
      await expect(import('./next.config')).rejects.toThrow(
        `A Vercel ${deployment} build needs the server's environment. Some environment variables are malformed:\n- ${SECRET_KEY} must be a Liveblocks secret key`,
      );
    },
  );

  it('fails a Vercel build with a malformed secret key', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv(SECRET_KEY, 'pk_prod_123');
    vi.resetModules();
    await expect(import('./next.config')).rejects.toThrow(
      `- ${SECRET_KEY} must be a Liveblocks secret key`,
    );
  });

  it('loads on a Vercel build with a secret key', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv(SECRET_KEY, 'sk_dev_123');
    vi.resetModules();
    await expect(import('./next.config')).resolves.toHaveProperty('default');
  });

  it.each([undefined, 'development'])(
    "loads with no secret key when it isn't a Vercel deploy (VERCEL_ENV %s), as in CI",
    async (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      vi.stubEnv(SECRET_KEY, '');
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

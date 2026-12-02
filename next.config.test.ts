import { afterEach, describe, expect, it, vi } from 'vitest';

const KEY = 'NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY';
describe('next.config.ts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('checks the environment when it loads, so a malformed value fails the build (#183)', async () => {
    vi.stubEnv(KEY, 'sk_prod_secret');
    vi.resetModules();
    await expect(import('./next.config')).rejects.toThrow(`- ${KEY} must be a Liveblocks`);
  });

  it('loads when the environment is well formed', async () => {
    vi.stubEnv(KEY, 'pk_prod_abc123');
    vi.resetModules();
    await expect(import('./next.config')).resolves.toHaveProperty('default');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE_URL = 'NEXT_PUBLIC_LIVEBLOCKS_BASE_URL';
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

  it('loads when the environment is well formed', async () => {
    vi.stubEnv(BASE_URL, 'http://localhost:1153');
    vi.resetModules();
    await expect(import('./next.config')).resolves.toHaveProperty('default');
  });
});

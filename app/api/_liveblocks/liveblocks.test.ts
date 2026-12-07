import { afterEach, describe, expect, it, vi } from 'vitest';

const SECRET_KEY = 'LIVEBLOCKS_SECRET_KEY';

/** The module as a new function instance loads it, with no client kept yet. */
async function freshModule() {
  vi.resetModules();
  return import('./liveblocks');
}

describe('sharedLiveblocksClient', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('makes one client, and gives the same one to later calls', async () => {
    vi.stubEnv(SECRET_KEY, 'sk_dev_123');
    const { sharedLiveblocksClient } = await freshModule();

    expect(sharedLiveblocksClient()).toBe(sharedLiveblocksClient());
  });

  it('throws on a missing key and keeps nothing, so a call once the key is set makes the client', async () => {
    vi.stubEnv(SECRET_KEY, '');
    const { sharedLiveblocksClient } = await freshModule();

    expect(() => sharedLiveblocksClient()).toThrow(
      `- ${SECRET_KEY} must be a Liveblocks secret key`,
    );

    vi.stubEnv(SECRET_KEY, 'sk_dev_123');
    const client = sharedLiveblocksClient();

    expect(sharedLiveblocksClient()).toBe(client);
  });
});

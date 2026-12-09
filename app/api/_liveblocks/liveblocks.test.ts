import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';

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

  it('throws a ServerNotSetUpError on a missing key and keeps nothing, so a call once the key is set makes the client', async () => {
    vi.stubEnv(SECRET_KEY, '');
    const { sharedLiveblocksClient, ServerNotSetUpError } = await freshModule();

    expect(() => sharedLiveblocksClient()).toThrow(ServerNotSetUpError);
    expect(() => sharedLiveblocksClient()).toThrow(
      `- ${SECRET_KEY} must be a Liveblocks secret key`,
    );

    vi.stubEnv(SECRET_KEY, 'sk_dev_123');
    const client = sharedLiveblocksClient();

    expect(sharedLiveblocksClient()).toBe(client);
  });
});

describe('the seams over a client that throws', () => {
  it('reject the call, rather than throwing when built, with what the client threw', async () => {
    const { liveblocksRoomProvisioner, liveblocksRoomTokenIssuer, ServerNotSetUpError } =
      await freshModule();
    const notSetUp = new ServerNotSetUpError(
      'LIVEBLOCKS_SECRET_KEY must be a Liveblocks secret key',
    );
    function getClient(): never {
      throw notSetUp;
    }

    const provisioner = liveblocksRoomProvisioner(getClient);
    const tokenIssuer = liveblocksRoomTokenIssuer(getClient);

    await expect(provisioner.create(createRoomId(() => crypto.randomUUID()))).rejects.toBe(
      notSetUp,
    );
    await expect(
      provisioner.write(
        createRoomId(() => crypto.randomUUID()),
        new Uint8Array(),
      ),
    ).rejects.toBe(notSetUp);
    await expect(provisioner.delete(createRoomId(() => crypto.randomUUID()))).rejects.toBe(
      notSetUp,
    );
    await expect(
      tokenIssuer.issue(
        createRoomId(() => crypto.randomUUID()),
        createSessionUserId(() => crypto.randomUUID()),
      ),
    ).rejects.toBe(notSetUp);
  });
});

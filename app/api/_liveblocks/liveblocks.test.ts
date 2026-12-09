import { describe, expect, it, vi } from 'vitest';
import {
  keepClientOnFirstUse,
  liveblocksRoomProvisioner,
  liveblocksRoomTokenIssuer,
  ServerNotSetUpError,
} from './liveblocks';
import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { type EnvVariables, serverEnv } from '@/env';

const SECRET_KEY = 'LIVEBLOCKS_SECRET_KEY';

describe('keepClientOnFirstUse', () => {
  it('makes one client, and gives the same one to later calls', () => {
    const readEnv = vi.fn(() => serverEnv({ [SECRET_KEY]: 'sk_dev_123' }));
    const client = keepClientOnFirstUse(readEnv);

    expect(client()).toBe(client());
    expect(readEnv).toHaveBeenCalledOnce();
  });

  it('throws a ServerNotSetUpError on a missing key and keeps nothing, so a call once the key is set makes the client', () => {
    let variables: EnvVariables = { [SECRET_KEY]: '' };
    const client = keepClientOnFirstUse(() => serverEnv(variables));

    expect(() => client()).toThrow(ServerNotSetUpError);
    expect(() => client()).toThrow(`- ${SECRET_KEY} must be a Liveblocks secret key`);

    variables = { [SECRET_KEY]: 'sk_dev_123' };
    const made = client();

    expect(client()).toBe(made);
  });
});

describe('the seams over a client that throws', () => {
  it('reject the call, rather than throwing when built, with what the client threw', async () => {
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

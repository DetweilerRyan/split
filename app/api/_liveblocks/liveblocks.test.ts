import type { Liveblocks } from '@liveblocks/node';
import { describe, expect, it, vi } from 'vitest';
import {
  isServerNotSetUp,
  keepClientOnFirstUse,
  liveblocksRoomProvisioner,
  liveblocksRoomTokenIssuer,
  type RoomProvisioner,
  ServerNotSetUpError,
} from './liveblocks';
import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { type EnvVariables, serverEnv } from '@/env';

const SECRET_KEY = 'LIVEBLOCKS_SECRET_KEY';
/** How long one call may take, as the routes set it. */
const CALL_TIMEOUT_MS = 8_000;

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

describe('isServerNotSetUp', () => {
  it('is true of a ServerNotSetUpError and false of any other error', () => {
    expect(isServerNotSetUp(new ServerNotSetUpError('no key'))).toBe(true);
    expect(isServerNotSetUp(new Error('no key'))).toBe(false);
    expect(isServerNotSetUp('no key')).toBe(false);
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

    const provisioner = liveblocksRoomProvisioner(getClient, CALL_TIMEOUT_MS);
    const tokenIssuer = liveblocksRoomTokenIssuer(getClient, CALL_TIMEOUT_MS);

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

describe('liveblocksRoomProvisioner', () => {
  it('gives each call a signal that aborts once the timeout it is given has passed', async () => {
    // Liveblocks' client at the edge, never answering, but giving up with its signal's reason
    // when the signal aborts, as its calls do.
    function untilAborted(options: { readonly signal: Readonly<AbortSignal> }) {
      return new Promise<never>((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(options.signal.reason as Error);
        });
      });
    }
    const client = {
      createRoom: (
        _roomId: string,
        _options: unknown,
        options: { readonly signal: Readonly<AbortSignal> },
      ) => untilAborted(options),
      sendYjsBinaryUpdate: (
        _roomId: string,
        _update: unknown,
        _params: unknown,
        options: { readonly signal: Readonly<AbortSignal> },
      ) => untilAborted(options),
      deleteRoom: (_roomId: string, options: { readonly signal: Readonly<AbortSignal> }) =>
        untilAborted(options),
    } as unknown as Liveblocks;
    const roomId = createRoomId(() => crypto.randomUUID());
    const calls = [
      (provisioner: RoomProvisioner) => provisioner.create(roomId),
      (provisioner: RoomProvisioner) => provisioner.write(roomId, new Uint8Array()),
      (provisioner: RoomProvisioner) => provisioner.delete(roomId),
    ];

    for (const call of calls) {
      let longSettled = false;
      void call(liveblocksRoomProvisioner(() => client, 60_000)).catch(() => {
        longSettled = true;
      });

      await expect(call(liveblocksRoomProvisioner(() => client, 10))).rejects.toMatchObject({
        name: 'TimeoutError',
      });
      expect(longSettled).toBe(false);
    }
  });
});

describe('liveblocksRoomTokenIssuer', () => {
  it('answers with the token Liveblocks issues for the user and the room', async () => {
    const roomId = createRoomId(() => crypto.randomUUID());
    const userId = createSessionUserId(() => crypto.randomUUID());
    const asked: unknown[] = [];
    // Liveblocks' client at the edge, answering as liveblocks.service.test.ts checks it does.
    const client = {
      prepareSession: (user: string) => ({
        allow: (room: string, permissions: readonly string[]) => ({
          authorize: () => {
            asked.push({ user, room, permissions });
            return Promise.resolve({ status: 200, body: JSON.stringify({ token: 'issued' }) });
          },
        }),
      }),
    } as unknown as Liveblocks;

    await expect(
      liveblocksRoomTokenIssuer(() => client, CALL_TIMEOUT_MS).issue(roomId, userId),
    ).resolves.toBe('issued');
    expect(asked).toStrictEqual([{ user: userId, room: roomId, permissions: ['room:write'] }]);
  });

  it('gives up with a TimeoutError once the timeout it is given has passed', async () => {
    // Liveblocks' client at the edge, never answering.
    const client = {
      prepareSession: () => ({
        allow: () => ({ authorize: () => new Promise<never>(() => {}) }),
      }),
    } as unknown as Liveblocks;
    const roomId = createRoomId(() => crypto.randomUUID());
    const userId = createSessionUserId(() => crypto.randomUUID());
    let longSettled = false;
    void liveblocksRoomTokenIssuer(() => client, 60_000)
      .issue(roomId, userId)
      .catch(() => {
        longSettled = true;
      });

    await expect(
      liveblocksRoomTokenIssuer(() => client, 10).issue(roomId, userId),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(longSettled).toBe(false);
  });
});

import { type Liveblocks, LiveblocksError } from '@liveblocks/node';
import { describe, expect, it, vi } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { type EnvVariables, serverEnv } from '@/env';

import {
  isServerNotSetUp,
  keepClientOnFirstUse,
  liveblocksRoomProvisioner,
  liveblocksRoomTokenIssuer,
  type RoomProvisioner,
  RoomServiceError,
  ServerNotSetUpError,
} from './liveblocks';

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

  it.each([401, 403])(
    'turns a %i into a ServerNotSetUpError, whose cause keeps the status and what Liveblocks threw',
    async (status) => {
      const refused = await refusal(status, 'Invalid secret key');

      const error = await createdWith(refused);

      expect(error).toStrictEqual(
        new ServerNotSetUpError(
          `Liveblocks refused LIVEBLOCKS_SECRET_KEY: Liveblocks answered "${String(status)}" with "Invalid secret key".`,
          { cause: new RoomServiceError(status, 'Invalid secret key', { cause: refused }) },
        ),
      );
      expect(error).toHaveProperty('cause.status', status);
      expect(error).toHaveProperty('cause.cause', refused);
    },
  );

  it('turns any other status into a RoomServiceError with that status, keeping what Liveblocks threw', async () => {
    const refused = await refusal(
      409,
      'Room with id "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001" already exists.',
    );

    const error = await createdWith(refused);

    expect(error).toStrictEqual(
      new RoomServiceError(
        409,
        'Room with id "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001" already exists.',
        { cause: refused },
      ),
    );
    expect(error).toHaveProperty('status', 409);
    expect(error).toHaveProperty('cause', refused);
  });

  it.each(['write', 'delete'] as const)(
    'wraps a refusal of %s the same way, keeping its status and what Liveblocks threw',
    async (call) => {
      const refused = await refusal(
        404,
        'Room with id "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001" not found.',
      );
      const client = {
        sendYjsBinaryUpdate: () => Promise.reject(refused),
        deleteRoom: () => Promise.reject(refused),
      } as unknown as Liveblocks;
      const provisioner = liveblocksRoomProvisioner(() => client, CALL_TIMEOUT_MS);
      const roomId = createRoomId(() => crypto.randomUUID());

      const error: unknown = await (
        call === 'write' ? provisioner.write(roomId, new Uint8Array()) : provisioner.delete(roomId)
      ).catch((caught: unknown) => caught);

      expect(error).toStrictEqual(
        new RoomServiceError(
          404,
          'Room with id "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001" not found.',
          { cause: refused },
        ),
      );
      expect(error).toHaveProperty('status', 404);
    },
  );

  it('passes a failure with no status through as it is', async () => {
    const unreachable = new TypeError('fetch failed');

    await expect(createdWith(unreachable)).resolves.toBe(unreachable);
  });
});

describe('RoomServiceError', () => {
  it('names its status in its message, and throws on assigning to it', () => {
    const error = new RoomServiceError(502, 'Bad gateway');

    expect(error).toHaveProperty('name', 'RoomServiceError');
    expect(error).toHaveProperty('message', 'Liveblocks answered "502" with "Bad gateway".');
    expect(() => {
      Object.assign(error, { status: 200 });
    }).toThrow(TypeError);
    expect(error.status).toBe(502);
  });
});

/** The error Liveblocks' client throws for an answer with `status` and `message`. */
function refusal(status: number, message: string): Promise<LiveblocksError> {
  return LiveblocksError.from(new Response(JSON.stringify({ message }), { status }));
}

/** What creating a room rejects with, over a client whose `createRoom` rejects with `thrown`. */
function createdWith(thrown: Readonly<Error>): Promise<unknown> {
  // Liveblocks' client at the edge, refusing as liveblocks.service.test.ts checks it does.
  const client = { createRoom: () => Promise.reject(thrown) } as unknown as Liveblocks;
  return liveblocksRoomProvisioner(() => client, CALL_TIMEOUT_MS)
    .create(createRoomId(() => crypto.randomUUID()))
    .then(
      () => 'created',
      (caught: unknown) => caught,
    );
}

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

  it.each([401, 403])(
    'turns a %i into a ServerNotSetUpError, whose cause keeps the status and the body',
    async (status) => {
      const error = await issuedWith({ status, body: '{"error":"Forbidden"}' });

      expect(error).toStrictEqual(
        new ServerNotSetUpError(
          `Liveblocks refused LIVEBLOCKS_SECRET_KEY: Liveblocks answered "${String(status)}" with "{\\"error\\":\\"Forbidden\\"}".`,
          { cause: new RoomServiceError(status, '{"error":"Forbidden"}') },
        ),
      );
      expect(error).toHaveProperty('cause.status', status);
    },
  );

  it('turns any other status into a RoomServiceError with that status and the body', async () => {
    const error = await issuedWith({
      status: 422,
      body: 'Room "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001" is invalid',
    });

    expect(error).toStrictEqual(
      new RoomServiceError(
        422,
        'Room "urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001" is invalid',
      ),
    );
    expect(error).toHaveProperty('status', 422);
  });

  it('passes a failed connection through as it is, as the provisioner does', async () => {
    const unreachable = new TypeError('fetch failed');

    await expect(
      issuedWith({ status: 503, body: 'Call failed.', error: unreachable }),
    ).resolves.toBe(unreachable);
  });
});

/** What issuing a token rejects with, over a client whose `authorize` answers `answer`. */
function issuedWith(answer: {
  readonly status: number;
  readonly body: string;
  readonly error?: Error;
}): Promise<unknown> {
  // Liveblocks' client at the edge, answering as liveblocks.service.test.ts checks it does.
  const client = {
    prepareSession: () => ({ allow: () => ({ authorize: () => Promise.resolve(answer) }) }),
  } as unknown as Liveblocks;
  return liveblocksRoomTokenIssuer(() => client, CALL_TIMEOUT_MS)
    .issue(
      createRoomId(() => crypto.randomUUID()),
      createSessionUserId(() => crypto.randomUUID()),
    )
    .then(
      () => 'issued',
      (caught: unknown) => caught,
    );
}

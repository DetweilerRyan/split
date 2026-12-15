import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Liveblocks, LiveblocksError } from '@liveblocks/node';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as Y from 'yjs';
import { z } from 'zod';

import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import type { ServerEnv } from '@/env';

import { LIVEBLOCKS_DEV_SECRET_KEY } from '../../../e2e/liveblocksDevServer';
import {
  RoomServiceError,
  ServerNotSetUpError,
  type RoomProvisioner,
  liveblocksClient,
  liveblocksRoomProvisioner,
  liveblocksRoomTokenIssuer,
} from './liveblocks';

// The contracts createReceiptRoom's and issueRoomToken's fakes keep, checked against Liveblocks'
// dev server.
const baseUrl = inject('liveblocksDevServerUrl');
const env: ServerEnv = {
  liveblocksSecretKey: LIVEBLOCKS_DEV_SECRET_KEY,
  liveblocksBaseUrl: baseUrl,
};
/** How long one call may take, as the routes set it. */
const CALL_TIMEOUT_MS = 8_000;
/** What Liveblocks' dev server says when it refuses a secret key. */
const KEY_REFUSED = "Invalid secret key. You can only use 'sk_localdev' as a secret key";

/** Reads what the module under test wrote, through Liveblocks' own client. */
const liveblocks = new Liveblocks({ secret: LIVEBLOCKS_DEV_SECRET_KEY, baseUrl });

/** A Yjs update that sets the `meta` map's `title`. */
function titled(title: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getMap('meta').set('title', title);
  return Y.encodeStateAsUpdate(doc);
}

describe("Liveblocks' rooms", () => {
  it('creates a room open only to a browser with a token for it', async () => {
    const roomId = createRoomId(() => crypto.randomUUID());

    await liveblocksRoomProvisioner(() => liveblocksClient(env), CALL_TIMEOUT_MS).create(roomId);
    // The dev server keeps the setting but ignores it, so a refused connection is checked on a
    // preview deployment instead, as service-testing.md says.
    expect((await liveblocks.getRoom(roomId)).defaultAccesses).toStrictEqual([]);
  });

  it('refuses to create a room that already exists', async () => {
    const provisioner = liveblocksRoomProvisioner(() => liveblocksClient(env), CALL_TIMEOUT_MS);
    const roomId = createRoomId(() => crypto.randomUUID());
    await provisioner.create(roomId);

    const refusal = provisioner.create(roomId);

    await expect(refusal).rejects.toStrictEqual(
      new RoomServiceError(409, `Room with id "${roomId}" already exists.`, {
        cause: expect.any(LiveblocksError),
      }),
    );
    await expect(refusal).rejects.toHaveProperty('status', 409);
  });

  it("writes an update into the room's document", async () => {
    const provisioner = liveblocksRoomProvisioner(() => liveblocksClient(env), CALL_TIMEOUT_MS);
    const roomId = createRoomId(() => crypto.randomUUID());
    await provisioner.create(roomId);

    await provisioner.write(roomId, titled('Taverna'));
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(await liveblocks.getYjsDocumentAsBinaryUpdate(roomId)));
    expect(doc.getMap('meta').toJSON()).toStrictEqual({ title: 'Taverna' });
  });

  it("refuses to write to a room that doesn't exist", async () => {
    const roomId = createRoomId(() => crypto.randomUUID());

    const refusal = liveblocksRoomProvisioner(() => liveblocksClient(env), CALL_TIMEOUT_MS).write(
      roomId,
      titled('Taverna'),
    );

    await expect(refusal).rejects.toStrictEqual(
      new RoomServiceError(404, `Room with id "${roomId}" not found.`, {
        cause: expect.any(LiveblocksError),
      }),
    );
    await expect(refusal).rejects.toHaveProperty('status', 404);
  });

  it("deletes a room that doesn't exist without refusing", async () => {
    await expect(
      liveblocksRoomProvisioner(() => liveblocksClient(env), CALL_TIMEOUT_MS).delete(
        createRoomId(() => crypto.randomUUID()),
      ),
    ).resolves.toBeUndefined();
  });

  it('deletes the room', async () => {
    const provisioner = liveblocksRoomProvisioner(() => liveblocksClient(env), CALL_TIMEOUT_MS);
    const roomId = createRoomId(() => crypto.randomUUID());
    await provisioner.create(roomId);

    await provisioner.delete(roomId);
    await expect(liveblocks.getRoom(roomId)).rejects.toThrow(`Room with id "${roomId}" not found.`);
  });

  it("refuses a secret key Liveblocks doesn't accept, as a key refusal", async () => {
    const provisioner = liveblocksRoomProvisioner(
      () =>
        liveblocksClient({
          ...env,
          liveblocksSecretKey: 'sk_not_this_project',
        }),
      CALL_TIMEOUT_MS,
    );

    const refusal = provisioner.create(createRoomId(() => crypto.randomUUID()));

    await expect(refusal).rejects.toStrictEqual(
      new ServerNotSetUpError(
        `Liveblocks refused LIVEBLOCKS_SECRET_KEY: Liveblocks answered "403" with "${KEY_REFUSED}".`,
        { cause: new RoomServiceError(403, KEY_REFUSED, { cause: expect.any(LiveblocksError) }) },
      ),
    );
    await expect(refusal).rejects.toHaveProperty('cause.status', 403);
    await expect(refusal).rejects.toHaveProperty('cause.cause.status', 403);
  });
});

/** What an access token says, read from the JSON Web Token's payload. */
const tokenPayload = z.object({
  k: z.string(),
  uid: z.string(),
  perms: z.record(z.string(), z.array(z.string())),
});

function payloadOf(token: string) {
  return tokenPayload.parse(
    JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')),
  );
}

describe("Liveblocks' tokens", () => {
  it('issues an access token for the user, to read and write the room and no other', async () => {
    const roomId = createRoomId(() => crypto.randomUUID());
    const userId = createSessionUserId(() => crypto.randomUUID());

    const token = await liveblocksRoomTokenIssuer(
      () => liveblocksClient(env),
      CALL_TIMEOUT_MS,
    ).issue(roomId, userId);

    expect(payloadOf(token)).toMatchObject({ k: 'acc', uid: userId });
    expect(payloadOf(token).perms).toStrictEqual({ [roomId]: ['room:write'] });
  });

  it('issues a new token each time', async () => {
    const tokenIssuer = liveblocksRoomTokenIssuer(() => liveblocksClient(env), CALL_TIMEOUT_MS);
    const roomId = createRoomId(() => crypto.randomUUID());
    const userId = createSessionUserId(() => crypto.randomUUID());

    expect(await tokenIssuer.issue(roomId, userId)).not.toBe(
      await tokenIssuer.issue(roomId, userId),
    );
  });

  it("refuses a secret key Liveblocks doesn't accept, as a key refusal", async () => {
    const tokenIssuer = liveblocksRoomTokenIssuer(
      () =>
        liveblocksClient({
          ...env,
          liveblocksSecretKey: 'sk_not_this_project',
        }),
      CALL_TIMEOUT_MS,
    );

    const refusal = tokenIssuer.issue(
      createRoomId(() => crypto.randomUUID()),
      createSessionUserId(() => crypto.randomUUID()),
    );

    await expect(refusal).rejects.toStrictEqual(
      new ServerNotSetUpError(
        `Liveblocks refused LIVEBLOCKS_SECRET_KEY: Liveblocks answered "403" with ${JSON.stringify(`{"error":"Forbidden","message":"${KEY_REFUSED}"}`)}.`,
        {
          cause: new RoomServiceError(403, `{"error":"Forbidden","message":"${KEY_REFUSED}"}`),
        },
      ),
    );
    await expect(refusal).rejects.toHaveProperty('cause.status', 403);
  });

  it("rejects with the failed connection's own error when Liveblocks can't be reached", async () => {
    const tokenIssuer = liveblocksRoomTokenIssuer(
      () =>
        liveblocksClient({
          ...env,
          liveblocksBaseUrl: 'http://127.0.0.1:1',
        }),
      CALL_TIMEOUT_MS,
    );

    await expect(
      tokenIssuer.issue(
        createRoomId(() => crypto.randomUUID()),
        createSessionUserId(() => crypto.randomUUID()),
      ),
    ).rejects.toThrow(new TypeError('fetch failed'));
  });
});

describe("Liveblocks' rooms and tokens, when Liveblocks doesn't answer", () => {
  // A local server that takes each request and never answers it. An address, not `localhost`,
  // which can name a different address than the one the server listens on.
  const silent = createServer(() => {});
  let silentEnv: ServerEnv;
  beforeAll(async () => {
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address() as AddressInfo;
    silentEnv = { ...env, liveblocksBaseUrl: `http://127.0.0.1:${String(port)}` };
  });
  afterAll(() => {
    silent.closeAllConnections();
    silent.close();
  });

  const calls: Readonly<Record<string, (provisioner: RoomProvisioner) => Promise<void>>> = {
    create: (provisioner) => provisioner.create(createRoomId(() => crypto.randomUUID())),
    write: (provisioner) =>
      provisioner.write(
        createRoomId(() => crypto.randomUUID()),
        titled('Taverna'),
      ),
    delete: (provisioner) => provisioner.delete(createRoomId(() => crypto.randomUUID())),
  };

  it.each(Object.entries(calls))('gives up on %s after the timeout', async (_name, call) => {
    await expect(
      call(liveblocksRoomProvisioner(() => liveblocksClient(silentEnv), 100)),
    ).rejects.toMatchObject({
      name: 'TimeoutError',
      message: 'The operation was aborted due to timeout',
    });
  });

  it('gives up on issuing a token after the timeout', async () => {
    await expect(
      liveblocksRoomTokenIssuer(() => liveblocksClient(silentEnv), 100).issue(
        createRoomId(() => crypto.randomUUID()),
        createSessionUserId(() => crypto.randomUUID()),
      ),
    ).rejects.toMatchObject({
      name: 'TimeoutError',
      message: 'The operation was aborted due to timeout',
    });
  });
});

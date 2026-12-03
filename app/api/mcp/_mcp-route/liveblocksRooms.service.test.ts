import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Liveblocks } from '@liveblocks/node';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as Y from 'yjs';
import { createRoomId } from '@/domain/room/roomId';
import type { ServerEnv } from '@/env';
import { LIVEBLOCKS_DEV_SECRET_KEY } from '../../../../e2e/liveblocksDevServer';
import {
  LiveblocksKeyRefusedError,
  type LiveblocksRooms,
  liveblocksRooms,
} from './liveblocksRooms';

// The contract createReceiptRoom's fake keeps, checked against Liveblocks' dev server.
const baseUrl = inject('liveblocksDevServerUrl');
const env: ServerEnv = {
  liveblocksSecretKey: LIVEBLOCKS_DEV_SECRET_KEY,
  liveblocksBaseUrl: baseUrl,
};
/** Reads what the module under test wrote, through Liveblocks' own client. */
const liveblocks = new Liveblocks({ secret: LIVEBLOCKS_DEV_SECRET_KEY, baseUrl });

/** A Yjs update that sets the `meta` map's `title`. */
function titled(title: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getMap('meta').set('title', title);
  return Y.encodeStateAsUpdate(doc);
}

describe("Liveblocks' rooms", () => {
  it('creates a room that any browser with the public key can write to', async () => {
    const roomId = createRoomId();

    await liveblocksRooms(env).create(roomId);
    expect((await liveblocks.getRoom(roomId)).defaultAccesses).toStrictEqual(['room:write']);
  });

  it('refuses to create a room that already exists', async () => {
    const rooms = liveblocksRooms(env);
    const roomId = createRoomId();
    await rooms.create(roomId);

    await expect(rooms.create(roomId)).rejects.toThrow(`Room with id "${roomId}" already exists.`);
  });

  it("writes an update into the room's document", async () => {
    const rooms = liveblocksRooms(env);
    const roomId = createRoomId();
    await rooms.create(roomId);

    await rooms.write(roomId, titled('Taverna'));
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(await liveblocks.getYjsDocumentAsBinaryUpdate(roomId)));
    expect(doc.getMap('meta').toJSON()).toStrictEqual({ title: 'Taverna' });
  });

  it("refuses to write to a room that doesn't exist", async () => {
    const roomId = createRoomId();

    await expect(liveblocksRooms(env).write(roomId, titled('Taverna'))).rejects.toThrow(
      `Room with id "${roomId}" not found.`,
    );
  });

  it("deletes a room that doesn't exist without refusing", async () => {
    await expect(liveblocksRooms(env).delete(createRoomId())).resolves.toBeUndefined();
  });

  it('deletes the room', async () => {
    const rooms = liveblocksRooms(env);
    const roomId = createRoomId();
    await rooms.create(roomId);

    await rooms.delete(roomId);
    await expect(liveblocks.getRoom(roomId)).rejects.toThrow(`Room with id "${roomId}" not found.`);
  });

  it("refuses a secret key Liveblocks doesn't accept, as a key refusal", async () => {
    const rooms = liveblocksRooms({ ...env, liveblocksSecretKey: 'sk_not_this_project' });

    await expect(rooms.create(createRoomId())).rejects.toStrictEqual(
      new LiveblocksKeyRefusedError(
        "Liveblocks refused LIVEBLOCKS_SECRET_KEY (403: Invalid secret key. You can only use 'sk_localdev' as a secret key).",
      ),
    );
  });
});

describe("Liveblocks' rooms, when Liveblocks doesn't answer", () => {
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

  const calls: Readonly<Record<string, (rooms: LiveblocksRooms) => Promise<void>>> = {
    create: (rooms) => rooms.create(createRoomId()),
    write: (rooms) => rooms.write(createRoomId(), titled('Taverna')),
    delete: (rooms) => rooms.delete(createRoomId()),
  };

  it.each(Object.entries(calls))('gives up on %s after the timeout', async (_name, call) => {
    await expect(call(liveblocksRooms(silentEnv, 100))).rejects.toMatchObject({
      name: 'TimeoutError',
      message: 'The operation was aborted due to timeout',
    });
  });
});

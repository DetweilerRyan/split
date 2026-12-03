// Every Liveblocks server call the app makes, and the only module that imports @liveblocks/node, so
// replacing Liveblocks changes this file. It holds the REST calls alone: what to write, and what to
// do when a call fails, are createReceiptRoom's.
import { Liveblocks } from '@liveblocks/node';
import type { RoomId } from '@/domain/room/roomId';
import type { ServerEnv } from '@/env';

/** Liveblocks' rooms, as the MCP route uses them. Each call rejects when Liveblocks refuses it. */
export type LiveblocksRooms = {
  /** Creates the room, open to any browser with the public key. Rejects if it already exists. */
  readonly create: (roomId: RoomId) => Promise<void>;
  /** Applies a Yjs update to the room's document. Rejects if the room doesn't exist. */
  readonly write: (roomId: RoomId, update: Readonly<Uint8Array>) => Promise<void>;
  /** Deletes the room and its document. */
  readonly delete: (roomId: RoomId) => Promise<void>;
};

/** The rooms of the Liveblocks project the secret key belongs to, on the server `env` names. */
export function liveblocksRooms(env: ServerEnv): LiveblocksRooms {
  const client = new Liveblocks({
    secret: env.liveblocksSecretKey,
    ...(env.liveblocksBaseUrl !== null ? { baseUrl: env.liveblocksBaseUrl } : {}),
  });
  return {
    create: async (roomId) => {
      // Browsers join with the public key, which Liveblocks lets into open rooms only.
      await client.createRoom(roomId, { defaultAccesses: ['room:write'] });
    },
    write: (roomId, update) => client.sendYjsBinaryUpdate(roomId, update),
    delete: (roomId) => client.deleteRoom(roomId),
  };
}

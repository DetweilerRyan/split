// Every Liveblocks server call the app makes, and the only app module that imports
// @liveblocks/node, so replacing Liveblocks changes this file. It holds the REST calls alone: what
// to write, and what to do when a call fails, are createReceiptRoom's. Its contract tests, in
// liveblocksRooms.service.test.ts, run against Liveblocks' dev server.
import { Liveblocks, LiveblocksError } from '@liveblocks/node';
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

/**
 * How long one call may take. The route has 30 s: three calls that each time out still leave
 * time to answer, so a failed write deletes its room and the agent hears why.
 */
export const LIVEBLOCKS_CALL_TIMEOUT_MS = 8_000;

/** Liveblocks refused the secret key: the server is set up wrong, and trying again won't help. */
export class LiveblocksKeyRefusedError extends Error {
  override readonly name = 'LiveblocksKeyRefusedError';
}

/**
 * The rooms of the Liveblocks project the secret key belongs to, on the server `env` names. A
 * call Liveblocks hasn't answered after `timeoutMs` rejects with a `TimeoutError`, and a refused
 * key rejects with a `LiveblocksKeyRefusedError`.
 */
export function liveblocksRooms(
  env: ServerEnv,
  timeoutMs: number = LIVEBLOCKS_CALL_TIMEOUT_MS,
): LiveblocksRooms {
  const client = new Liveblocks({
    secret: env.liveblocksSecretKey,
    ...(env.liveblocksBaseUrl !== null ? { baseUrl: env.liveblocksBaseUrl } : {}),
  });
  function options() {
    return { signal: AbortSignal.timeout(timeoutMs) };
  }
  return {
    create: async (roomId) => {
      // Browsers join with the public key, which Liveblocks lets into open rooms only.
      await keyChecked(client.createRoom(roomId, { defaultAccesses: ['room:write'] }, options()));
    },
    write: (roomId, update) =>
      keyChecked(client.sendYjsBinaryUpdate(roomId, update, {}, options())),
    delete: (roomId) => keyChecked(client.deleteRoom(roomId, options())),
  };
}

/** `call`, with Liveblocks' refusal of the secret key turned into a `LiveblocksKeyRefusedError`. */
async function keyChecked<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof LiveblocksError && (error.status === 401 || error.status === 403)) {
      throw new LiveblocksKeyRefusedError(
        `Liveblocks refused LIVEBLOCKS_SECRET_KEY (${String(error.status)}: ${error.message}).`,
      );
    }
    throw error;
  }
}

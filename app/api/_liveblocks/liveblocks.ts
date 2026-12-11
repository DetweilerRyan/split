// Every Liveblocks server call the app makes, and the only app module that imports
// @liveblocks/node, so replacing Liveblocks changes this file. The MCP route and the token route
// both use it. It holds the REST calls alone: what to write, and what to do when a call fails, are
// their callers'. Its contract tests, in liveblocks.service.test.ts, run against Liveblocks' dev
// server.
// RoomProvisioner, RoomTokenIssuer, ServerNotSetUpError and isServerNotSetUp are named for what
// each route file, a composition root, wires in, not for Liveblocks. Only the functions that build
// them name it. The owner chose the names on #243.
// Each route keeps one client per function instance, made on first use, as the owner chose on
// #243. Since #299, each route builds its own from the environment it reads, so the two routes no
// longer share one; Vercel gives each route its own function anyway. The client opens no
// connection; Node's fetch reuses connections whichever client calls it.
// Each seam reads the client when it's called, so building one can't throw, and a server that
// isn't set up rejects the call with a ServerNotSetUpError, as the owner chose on #243.
import { Liveblocks, LiveblocksError } from '@liveblocks/node';
import { z } from 'zod';
import type { RoomId } from '@/domain/room/roomId';
import type { SessionUserId } from '@/domain/user/sessionUserId';
import type { ServerEnv } from '@/env';

/**
 * What the MCP route needs to make a room: create it, write the receipt in, and delete it if the
 * write fails. Each call rejects when the rooms' server refuses it, and with a
 * `ServerNotSetUpError` when the server isn't set up to reach it.
 */
export type RoomProvisioner = {
  /** Creates the room, open only to a browser with a token for it. Rejects if it already exists. */
  readonly create: (roomId: RoomId) => Promise<void>;
  /** Applies a Yjs update to the room's document. Rejects if the room doesn't exist. */
  readonly write: (roomId: RoomId, update: Readonly<Uint8Array>) => Promise<void>;
  /** Deletes the room and its document. */
  readonly delete: (roomId: RoomId) => Promise<void>;
};

/**
 * How long one call may take. The MCP route has 30 s: three calls that each time out still leave
 * time to answer, so a failed write deletes its room and the agent hears why. The token route has
 * 15 s for its one call.
 */
export const LIVEBLOCKS_CALL_TIMEOUT_MS = 8_000;

/**
 * The server isn't set up to reach the rooms' service: a setting is missing or malformed, or the
 * service refused the secret key. Trying again won't help until someone fixes the deploy. The
 * routes check for it without knowing which service it is.
 */
export class ServerNotSetUpError extends Error {
  override readonly name = 'ServerNotSetUpError';
}

/** Whether `error` says the server isn't set up to reach the rooms' service. */
export function isServerNotSetUp(error: unknown): boolean {
  return error instanceof ServerNotSetUpError;
}

/**
 * A room provisioner over the Liveblocks project of the client `getClient` gives, read on each
 * call. A call Liveblocks hasn't answered after `timeoutMs` rejects with a `TimeoutError`. A
 * refused key rejects with a `ServerNotSetUpError`, as does `getClient` when it throws one.
 */
export function liveblocksRoomProvisioner(
  getClient: () => Liveblocks,
  timeoutMs: number = LIVEBLOCKS_CALL_TIMEOUT_MS,
): RoomProvisioner {
  function options() {
    return { signal: AbortSignal.timeout(timeoutMs) };
  }
  return {
    create: async (roomId) => {
      // No default access: a browser joins with a token for this room, from
      // liveblocksRoomTokenIssuer.
      await keyChecked(getClient().createRoom(roomId, { defaultAccesses: [] }, options()));
    },
    write: async (roomId, update) => {
      await keyChecked(getClient().sendYjsBinaryUpdate(roomId, update, {}, options()));
    },
    delete: async (roomId) => {
      await keyChecked(getClient().deleteRoom(roomId, options()));
    },
  };
}

/** What the token route needs: a token for one browser to open one room. */
export type RoomTokenIssuer = {
  /**
   * A token that lets `userId` read and write `roomId`, and no other room. Rejects when the
   * issuer refuses or can't be reached, and with a `ServerNotSetUpError` when the server isn't set
   * up to reach it.
   */
  readonly issue: (roomId: RoomId, userId: SessionUserId) => Promise<string>;
};

/** What Liveblocks answers when it issues a token. */
const issuedToken = z.object({ token: z.string() });

/**
 * A room token issuer over the Liveblocks project of the client `getClient` gives, read on each
 * call. A call Liveblocks hasn't answered after `timeoutMs` rejects with a `TimeoutError`. A
 * refused key rejects with a `ServerNotSetUpError`, as does `getClient` when it throws one.
 */
export function liveblocksRoomTokenIssuer(
  getClient: () => Liveblocks,
  timeoutMs: number = LIVEBLOCKS_CALL_TIMEOUT_MS,
): RoomTokenIssuer {
  return {
    issue: async (roomId, userId) => {
      // `room:write`, the older name for `*:write`, which Liveblocks' dev server also accepts.
      const { status, body, error } = await timedOut(
        getClient().prepareSession(userId).allow(roomId, ['room:write']).authorize(),
        timeoutMs,
      );
      if (status === 401 || status === 403) {
        throw new ServerNotSetUpError(
          `Liveblocks refused LIVEBLOCKS_SECRET_KEY (${String(status)}: ${body}).`,
        );
      }
      if (status !== 200) {
        throw new Error(`Liveblocks didn't issue a token (${String(status)}: ${body}).`, {
          cause: error,
        });
      }
      return issuedToken.parse(JSON.parse(body)).token;
    },
  };
}

/**
 * `call`, or a `TimeoutError` once `timeoutMs` has passed. `authorize()` takes no abort signal, so
 * the call itself carries on, and only its answer is dropped.
 */
function timedOut<T>(call: Promise<T>, timeoutMs: number): Promise<T> {
  const signal = AbortSignal.timeout(timeoutMs);
  return Promise.race([
    call,
    new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        // The error AbortSignal.timeout gives the other calls, so callers can treat them alike.
        reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
      });
    }),
  ]);
}

/** A Liveblocks client with the secret key, for the server `env` names. It opens no connection. */
export function liveblocksClient(env: ServerEnv): Liveblocks {
  return new Liveblocks({
    secret: env.liveblocksSecretKey,
    ...(env.liveblocksBaseUrl !== null ? { baseUrl: env.liveblocksBaseUrl } : {}),
  });
}

/**
 * A getter for one Liveblocks client, made on its first call from the server's environment that
 * `readEnv` parses. When `readEnv` throws, as on a missing or malformed variable, the getter throws
 * a `ServerNotSetUpError` with its message, and keeps nothing, so the next call reads again. The
 * client lives in the closure, as contained state asks of state outside src/sync/. A route keeps
 * the getter while its instance is warm, and every request the instance serves shares the client
 * on purpose: it holds the server's key, and nothing of a request's.
 */
export function keepClientOnFirstUse(readEnv: () => ServerEnv): () => Liveblocks {
  let kept: Liveblocks | undefined;
  return () => {
    if (kept === undefined) {
      try {
        kept = liveblocksClient(readEnv());
      } catch (error) {
        throw new ServerNotSetUpError(error instanceof Error ? error.message : String(error), {
          cause: error,
        });
      }
    }
    return kept;
  };
}

/** `call`, with Liveblocks' refusal of the secret key turned into a `ServerNotSetUpError`. */
async function keyChecked<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof LiveblocksError && (error.status === 401 || error.status === 403)) {
      throw new ServerNotSetUpError(
        `Liveblocks refused LIVEBLOCKS_SECRET_KEY (${String(error.status)}: ${error.message}).`,
      );
    }
    throw error;
  }
}

// The app server's one call to Convex: it makes a new room there, holding its receipt. It calls
// Convex's HTTP API with a room pass it signs for itself, so it needs no key of Convex's. Its
// contract tests, in convexRoomHost.service.test.ts, run against a local Convex backend.

import { convexToJson } from 'convex/values';
import { z } from 'zod';

import type { RoomId } from '@/domain/room/roomId';

/**
 * The server isn't set up to make rooms: a setting is missing or malformed, or Convex refused the
 * pass the server signed, as it does when the deployment holds another key. Trying again won't
 * help until someone fixes the deploy.
 */
export class ServerNotSetUpError extends Error {
  override readonly name = 'ServerNotSetUpError';
}

/** Whether `error` says the server isn't set up to make rooms. */
export function isServerNotSetUp(error: unknown): boolean {
  return error instanceof ServerNotSetUpError;
}

/** What Convex answers a function called over HTTP: that it ran, or why it didn't. */
const answerSchema = z.union([
  z.object({ status: z.literal('success') }),
  z.object({ status: z.literal('error'), errorMessage: z.string() }),
]);

export type ConvexRoomHostDeps = {
  /** The Convex deployment's address. Throws a `ServerNotSetUpError` when it isn't set. */
  readonly url: () => string;
  /** A room pass for `roomId`. Throws a `ServerNotSetUpError` when the server has no key. */
  readonly pass: (roomId: RoomId) => Promise<string>;
  /** Sends a request, as `fetch` does. */
  readonly post: (
    url: string,
    init: {
      readonly method: 'POST';
      readonly headers: Readonly<Record<string, string>>;
      readonly body: string;
      readonly signal: Readonly<AbortSignal>;
    },
  ) => Promise<Pick<Response, 'status' | 'text'>>;
  /** How long the call may take before it rejects with a `TimeoutError`. */
  readonly timeoutMs: number;
};

/** What makes a room for a new receipt. */
export type ConvexRoomHost = {
  /**
   * Makes the room, holding `update`, its document as one Yjs update. Rejects if the room exists,
   * or Convex refuses or can't be reached, and with a `ServerNotSetUpError` when the server isn't
   * set up to reach it.
   */
  readonly create: (roomId: RoomId, update: Readonly<Uint8Array>) => Promise<void>;
};

/** What Convex said, as text, however it answered. */
function reasonIn(status: number, body: string): string {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    // Not JSON: the text itself says what there is to say.
  }
  const answer = answerSchema.safeParse(parsed).data;
  const said = answer?.status === 'error' ? answer.errorMessage : body;
  return `Convex answered "${String(status)}" with ${JSON.stringify(said)}.`;
}

/** Whether Convex's answer says `rooms:create` ran. */
function ranIn(status: number, body: string): boolean {
  if (status !== 200) return false;
  try {
    return answerSchema.safeParse(JSON.parse(body)).data?.status === 'success';
  } catch {
    return false;
  }
}

/** A room host over the Convex deployment `deps.url` names, read on each call. */
export function convexRoomHost(deps: ConvexRoomHostDeps): ConvexRoomHost {
  return {
    create: async (roomId, update) => {
      const url = deps.url();
      const pass = await deps.pass(roomId);
      // From the deployment's root, whatever slash or path the address ends in.
      const answer = await deps.post(new URL('/api/mutation', url).href, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${pass}` },
        body: JSON.stringify({
          path: 'rooms:create',
          args: convexToJson({ roomId, update: update.slice().buffer }),
          format: 'json',
        }),
        signal: AbortSignal.timeout(deps.timeoutMs),
      });
      const body = await answer.text();
      if (ranIn(answer.status, body)) return;
      const reason = reasonIn(answer.status, body);
      // Convex takes no pass it can't check: the deployment has no key, or another's.
      if (answer.status === 401 || answer.status === 403 || body.includes('no pass for the room')) {
        throw new ServerNotSetUpError(`Convex refused the pass this server signed: ${reason}`);
      }
      throw new Error(reason);
    },
  };
}

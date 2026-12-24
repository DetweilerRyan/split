// The app server's one call to Convex: it makes a new room there, holding its receipt. It calls
// Convex's HTTP API with a room pass it signs for itself, so it needs no key of Convex's. Its
// contract tests, in convexRoomHost.service.test.ts, run against a local Convex backend.

import { convexToJson } from 'convex/values';
import { z } from 'zod';

import type { RoomId } from '@/domain/room/roomId';
import { NO_PASS, ROOM_EXISTS } from '@/domain/room/roomRefusals';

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
  // `errorData` is what a function refused with, as src/domain/room/roomRefusals.ts lists.
  z.object({
    status: z.literal('error'),
    errorMessage: z.string(),
    errorData: z.unknown().optional(),
  }),
]);

type Answer = z.infer<typeof answerSchema>;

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

/** Convex's answer, read, or null when it's none this knows. */
function answerIn(body: string): Answer | null {
  try {
    return answerSchema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    // Not JSON.
    return null;
  }
}

/** What Convex said, as text, however it answered. */
function reasonIn(status: number, body: string, answer: Answer | null): string {
  if (answer?.status === 'error' && answer.errorData === ROOM_EXISTS) {
    return 'The room already exists.';
  }
  const said = answer?.status === 'error' ? answer.errorMessage : body;
  return `Convex answered "${String(status)}" with ${JSON.stringify(said)}.`;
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
      const said = answerIn(body);
      if (answer.status === 200 && said?.status === 'success') return;
      const reason = reasonIn(answer.status, body, said);
      // Convex takes no pass it can't check: the deployment has no key, or another's.
      const refusedPass = said?.status === 'error' && said.errorData === NO_PASS;
      if (answer.status === 401 || answer.status === 403 || refusedPass) {
        throw new ServerNotSetUpError(`Convex refused the pass this server signed: ${reason}`);
      }
      throw new Error(reason);
    },
  };
}

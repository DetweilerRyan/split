import { ConvexHttpClient } from 'convex/browser';
import { ConvexError, type Value, convexToJson } from 'convex/values';

import type { RoomId } from '@/domain/room/roomId';
import { quoted } from '@/utils/quoted';

import { api } from '../../../convex/_generated/api';

// Makes a receipt's room on the data service, which Convex runs, for the MCP tool, in the three
// steps the tool takes: create, write, and delete if the write fails. Convex's `rooms:create` makes
// the room and writes the receipt in one, so only the write calls it.

export type ConvexRoomHostDeps = {
  /** The data service's URL, read on each call, so a build needs no settings. Throws if it's unset. */
  readonly readUrl: () => string;
  /** What sends a request, as the platform's `fetch` does. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's own types, which the rule doesn't take as readonly.
  readonly fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

export type ConvexRoomHostConfig = {
  /** How long one call may take, in milliseconds, before it's given up. */
  readonly callWithinMs: number;
};

/**
 * The server isn't set up to reach the data service: its URL is missing or malformed. Trying again
 * won't help until someone fixes the deploy.
 */
export class RoomHostNotSetUpError extends Error {
  override readonly name = 'RoomHostNotSetUpError';
}

/** Whether `error` is a refusal: what Convex's client throws for a function's `ConvexError`. */
function isRefusal(error: unknown): error is ConvexError<Value> {
  return error instanceof ConvexError;
}

/**
 * What a refusal carries, as text: a code as it is, since a function in `convex/` refuses with
 * one, and anything else as the JSON Convex writes it as.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
function refusalText(data: Value): string {
  return typeof data === 'string' ? data : JSON.stringify(convexToJson(data));
}

/**
 * Why a write failed, in words fit for whoever called the tool. What Convex's client throws can
 * hold the service's whole response, so it goes on only as the cause.
 */
function failure(error: unknown): Error {
  if (isRefusal(error)) {
    return new Error(`The data service refused the room: ${quoted(refusalText(error.data))}`, {
      cause: error,
    });
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new Error('The data service took too long to answer', { cause: error });
  }
  return new Error('The data service failed', { cause: error });
}

/**
 * A room host over the data service at the URL `readUrl` gives. Each call has a client of its own:
 * Convex's HTTP client sends its mutations one after another, so sharing one would make each
 * request wait for the others'.
 */
export function convexRoomHost(
  { readUrl, fetch: send }: ConvexRoomHostDeps,
  { callWithinMs }: ConvexRoomHostConfig,
) {
  function client(): ConvexHttpClient {
    try {
      return new ConvexHttpClient(readUrl(), {
        fetch: async (input, init) =>
          send(input, { ...init, signal: AbortSignal.timeout(callWithinMs) }),
      });
    } catch (error) {
      throw new RoomHostNotSetUpError(error instanceof Error ? error.message : String(error), {
        cause: error,
      });
    }
  }
  return {
    /** Checks only that the server is set up to reach the data service, so the tool says so first. */
    create: async (_roomId: RoomId): Promise<void> => {
      await Promise.resolve(client());
    },
    /** Makes the room, holding `update`. Rejects, saying why, if it exists, is refused or fails. */
    write: async (roomId: RoomId, update: Readonly<Uint8Array>): Promise<void> => {
      const made = client();
      try {
        // Convex takes bytes as an `ArrayBuffer` of exactly them.
        await made.mutation(api.rooms.create, { roomId, update: update.slice().buffer });
      } catch (error) {
        throw failure(error);
      }
    },
    /**
     * Does nothing: the data service has no call to delete a room. A write it refused made none.
     * One that timed out may still have made its room, under an id nobody was given.
     */
    delete: async (_roomId: RoomId): Promise<void> => {
      await Promise.resolve();
    },
    isNotSetUp: (error: unknown): boolean => error instanceof RoomHostNotSetUpError,
  };
}

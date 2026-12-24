import type { RoomId } from '@/domain/room/roomId';

import { api } from '../../../convex/_generated/api';

// Makes a receipt's room on Convex, for the MCP tool, in the three steps the tool takes: create,
// write, and delete if the write fails. Convex's `rooms:create` makes the room and writes the
// receipt in one, so only the write calls Convex.

/** What this reads of Convex's HTTP client: the one call it makes. */
type Client = {
  readonly mutation: (
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
    reference: typeof api.rooms.create,
    args: { readonly roomId: string; readonly update: ArrayBuffer },
  ) => Promise<unknown>;
};

/**
 * The server isn't set up to reach Convex: the deployment's URL is missing or malformed. Trying
 * again won't help until someone fixes the deploy.
 */
export class ConvexNotSetUpError extends Error {
  override readonly name = 'ConvexNotSetUpError';
}

/**
 * A room host over the Convex deployment at the URL `readUrl` gives, read on each call, so a build
 * needs no settings. `clientAt` makes a client for one call: Convex's HTTP client sends its
 * mutations one after another, so sharing one would make each request wait for the others'.
 */
export function convexRoomHost(readUrl: () => string, clientAt: (url: string) => Client) {
  function client(): Client {
    try {
      return clientAt(readUrl());
    } catch (error) {
      throw new ConvexNotSetUpError(error instanceof Error ? error.message : String(error), {
        cause: error,
      });
    }
  }
  return {
    /** Checks only that the server is set up to reach Convex, so the tool says so before writing. */
    create: async (_roomId: RoomId): Promise<void> => {
      await Promise.resolve(client());
    },
    /** Makes the room, holding `update`. Rejects if it exists, or Convex refuses the update. */
    write: async (roomId: RoomId, update: Readonly<Uint8Array>): Promise<void> => {
      // Convex takes bytes as an `ArrayBuffer` of exactly them.
      await client().mutation(api.rooms.create, { roomId, update: update.slice().buffer });
    },
    /**
     * Does nothing: Convex has no call to delete a room. A write Convex refused made none. One
     * that timed out may still have made its room, under an id nobody was given.
     */
    delete: async (_roomId: RoomId): Promise<void> => {
      await Promise.resolve();
    },
    isNotSetUp: (error: unknown): boolean => error instanceof ConvexNotSetUpError,
  };
}

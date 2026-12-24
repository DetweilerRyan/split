import { ZodError } from 'zod';

import type { RoomId } from '@/domain/room/roomId';

import { api } from '../../../convex/_generated/api';

// Makes a receipt's room on Convex, for the MCP tool, in the three steps the tool takes: create,
// write, and delete if the write fails. Convex's `rooms:create` makes the room and writes the
// receipt in one, so only the write does anything, and nothing is ever half-made.

/** What this reads of Convex's HTTP client: the one call it makes. */
type Client = {
  readonly mutation: (
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Convex's own type, which the rule doesn't take as readonly.
    reference: typeof api.rooms.create,
    args: { readonly roomId: string; readonly update: ArrayBuffer },
  ) => Promise<unknown>;
};

/**
 * A room host over the Convex deployment of the client `getClient` gives, read on each call, so a
 * build needs no settings. `getClient` throws a `ZodError` when the deployment's URL isn't set.
 */
export function convexRoomHost(getClient: () => Client) {
  return {
    /** Checks only that the server is set up to reach Convex, so the tool says so before writing. */
    create: async (_roomId: RoomId): Promise<void> => {
      await Promise.resolve(getClient());
    },
    /** Makes the room, holding `update`. Rejects if it exists, or Convex refuses the update. */
    write: async (roomId: RoomId, update: Readonly<Uint8Array>): Promise<void> => {
      // Convex takes bytes as an `ArrayBuffer` of exactly them.
      await getClient().mutation(api.rooms.create, { roomId, update: update.slice().buffer });
    },
    /** Nothing to delete: a write that fails made no room. */
    delete: async (_roomId: RoomId): Promise<void> => {
      await Promise.resolve();
    },
    isNotSetUp: (error: unknown): boolean => error instanceof ZodError,
  };
}

/** `make`'s value, made on the first call and kept, so a module can hold it without making it on load. */
export function onFirstUse<Value>(make: () => Value): () => Value {
  const kept: { value?: Value } = {};
  return () => (kept.value ??= make());
}

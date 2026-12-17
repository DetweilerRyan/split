import { ConvexClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

import type { RoomId } from '@/domain/room/roomId';

import type { RoomServer } from './roomCopyStore';

// The functions convex/rooms.ts exports, by name. Convex can generate these from the deployed
// functions, but only through its CLI, so a fresh checkout would fail its type check until it ran.
const versionOf = makeFunctionReference<'query', { readonly roomId: RoomId }, string>(
  'rooms:version',
);
const messageFrom = makeFunctionReference<
  'query',
  { readonly roomId: RoomId; readonly theirs: string },
  string
>('rooms:message');
const takeMessage = makeFunctionReference<
  'mutation',
  { readonly roomId: RoomId; readonly message: string },
  null
>('rooms:take');

/**
 * The rooms on the Convex deployment at `url`, over one connection, which reconnects by itself.
 * `close` ends the connection for good.
 */
export function connectToConvex(url: string): RoomServer & { readonly close: () => Promise<void> } {
  const client = new ConvexClient(url);
  return {
    watchVersion: (roomId, onVersion, onError) => {
      const watch = client.onUpdate(versionOf, { roomId }, onVersion, onError);
      return () => watch.unsubscribe();
    },
    messageFor: (roomId, theirs) => client.query(messageFrom, { roomId, theirs }),
    take: async (roomId, message) => {
      await client.mutation(takeMessage, { roomId, message });
    },
    close: () => client.close(),
  };
}

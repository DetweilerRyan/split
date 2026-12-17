import { ConvexClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

import type { RoomId } from '@/domain/room/roomId';

import type { RoomServer } from './roomCopyStore';
import { type RoomPassDeps, roomPassKeeper } from './roomPassKeeper';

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
 * The server's copy of `roomId`, on the Convex deployment at `url`. The connection is the room's
 * own, since a pass opens one room. It reconnects by itself, with a new pass when it needs one.
 * `close` ends it for good.
 */
export function connectToConvex(
  { url, roomId }: { readonly url: string; readonly roomId: RoomId },
  deps: RoomPassDeps,
): RoomServer & { readonly close: () => Promise<void> } {
  const pass = roomPassKeeper(deps);
  // Without `initialAuthTokenReuse` the client asks for two passes each time it opens a room.
  const client = new ConvexClient(url, { initialAuthTokenReuse: true });
  client.setAuth(() => pass.next());
  return {
    watchVersion: (onVersion, onError) => {
      const watch = client.onUpdate(versionOf, { roomId }, onVersion, onError);
      return () => watch.unsubscribe();
    },
    messageFor: (theirs) => client.query(messageFrom, { roomId, theirs }),
    take: async (message) => {
      await client.mutation(takeMessage, { roomId, message });
    },
    close: () => {
      pass.stop();
      return client.close();
    },
  };
}

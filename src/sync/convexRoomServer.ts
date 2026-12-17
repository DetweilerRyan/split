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

const listHere = makeFunctionReference<'query', { readonly roomId: RoomId }, readonly Here[]>(
  'here:list',
);
const sayHere = makeFunctionReference<
  'mutation',
  { readonly roomId: RoomId; readonly phone: string; readonly person: string | null },
  null
>('here:say');

/** A phone in the room now, and the id of the person on it, or null before it says. */
export type Here = { readonly phone: string; readonly person: string | null };

/** The room's server, and who it says is in the room. */
export type ConvexRoom = RoomServer & {
  /** Calls `onHere` with the phones in the room now, and each time that changes. Returns a stop. */
  readonly watchHere: (
    onHere: (here: readonly Here[]) => void,
    onError: (error: unknown) => void,
  ) => () => void;
  /** Says `phone` is in the room, as `person`. */
  readonly sayHere: (phone: string, person: string | null) => Promise<void>;
  /** Whether the connection is up. */
  readonly isConnected: () => boolean;
  /** Asks again now for a pass it's waiting to ask for, such as once the phone wakes. */
  readonly hurry: () => void;
  /** Drops the connection, which has gone silent, so the client opens another. */
  readonly drop: () => void;
  readonly close: () => Promise<void>;
};

/**
 * A `WebSocket` class for Convex's client, and a way to drop the connection it last opened. A phone
 * that moves between networks can hold a connection that's dead without knowing. The client waits
 * 60 s before it doubts one, and a dead one doesn't say it has closed, so `drop` says so for it.
 */
function droppableSocket() {
  let latest: WebSocket | null = null;
  return {
    socketClass: new Proxy(WebSocket, {
      construct(target, args: ConstructorParameters<typeof WebSocket>) {
        latest = new target(...args);
        return latest;
      },
    }),
    drop(): void {
      const dead = latest;
      const tellClient = dead?.onclose;
      if (dead === null || tellClient === null || tellClient === undefined) return;
      dead.onopen = dead.onmessage = dead.onerror = dead.onclose = null;
      dead.close();
      tellClient.call(dead, new CloseEvent('close', { code: 4000 }));
    },
  };
}

/**
 * The server's copy of `roomId`, on the Convex deployment at `url`. The connection is the room's
 * own, since a pass opens one room. It reconnects by itself, with a new pass when it needs one.
 * `close` ends it for good.
 */
export function connectToConvex(
  { url, roomId }: { readonly url: string; readonly roomId: RoomId },
  deps: RoomPassDeps,
): ConvexRoom {
  const pass = roomPassKeeper(deps);
  const { socketClass, drop } = droppableSocket();
  // Without `initialAuthTokenReuse` the client asks for two passes each time it opens a room.
  const client = new ConvexClient(url, {
    initialAuthTokenReuse: true,
    webSocketConstructor: socketClass,
  });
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
    watchHere: (onHere, onError) => {
      const watch = client.onUpdate(listHere, { roomId }, onHere, onError);
      return () => watch.unsubscribe();
    },
    sayHere: async (phone, person) => {
      await client.mutation(sayHere, { roomId, phone, person });
    },
    isConnected: () => client.client.connectionState().isWebSocketConnected,
    hurry: () => pass.hurry(),
    drop,
    close: () => {
      pass.stop();
      return client.close();
    },
  };
}

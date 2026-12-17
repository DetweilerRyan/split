import { ConvexClient, type ConvexClientOptions } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

import type { RoomId } from '@/domain/room/roomId';

import type { RoomServer } from './roomCopyStore';
import { type RoomPassDeps, roomPassKeeper } from './roomPassKeeper';
import { silenceWatch } from './silenceWatch';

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
  /**
   * Stops waiting longer after each failure, such as once the phone wakes or changes networks: it
   * asks now for a pass it's waiting for, and doubts a silent connection soon.
   */
  readonly hurry: () => void;
  /** Drops the connection, which has gone silent, and has the client open another at once. */
  readonly drop: () => void;
  readonly close: () => Promise<void>;
};

/** How the connection is made, and dropped when it has gone silent. The root builds it. */
export type DroppableSocket = {
  readonly SocketClass: NonNullable<ConvexClientOptions['webSocketConstructor']>;
  /** Calls `listener` each time the client has begun to open a connection, before it's up. */
  readonly onDial: (listener: () => void) => void;
  readonly drop: () => void;
};

/**
 * The server's copy of `roomId`, on the Convex deployment at `url`. The connection is the room's
 * own, since a pass opens one room. It reconnects by itself, with a new pass when it needs one.
 * `close` ends it for good.
 */
export function connectToConvex(
  { url, roomId }: { readonly url: string; readonly roomId: RoomId },
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `SocketClass` is the type Convex's client takes, whose sockets have handlers to set.
  deps: RoomPassDeps & { readonly socket: DroppableSocket; readonly onSilence: () => void },
): ConvexRoom {
  const pass = roomPassKeeper(deps);
  const silence = silenceWatch({
    scheduler: deps.scheduler,
    onSilence: () => {
      deps.onSilence();
      deps.socket.drop();
    },
  });
  // Without `initialAuthTokenReuse` the client asks for two passes each time it opens a room.
  const client = new ConvexClient(url, {
    initialAuthTokenReuse: true,
    webSocketConstructor: deps.socket.SocketClass,
  });
  function authenticate(): void {
    client.setAuth(() => pass.next());
  }
  authenticate();
  // The server hangs up on an expired pass, and the client then waits up to 24 s to try again. So a
  // phone that slept past its pass holds the new connection, as `setAuth` does, until it has another.
  deps.socket.onDial(() => {
    if (pass.hasExpired()) authenticate();
  });
  return {
    watchVersion: (onVersion, onError) => {
      const watch = client.onUpdate(versionOf, { roomId }, onVersion, onError);
      return () => watch.unsubscribe();
    },
    messageFor: (theirs) => silence.during(client.query(messageFrom, { roomId, theirs })),
    take: async (message) => {
      await silence.during(client.mutation(takeMessage, { roomId, message }));
    },
    watchHere: (onHere, onError) => {
      const watch = client.onUpdate(listHere, { roomId }, onHere, onError);
      return () => watch.unsubscribe();
    },
    sayHere: async (phone, person) => {
      await silence.during(client.mutation(sayHere, { roomId, phone, person }));
    },
    isConnected: () => client.client.connectionState().isWebSocketConnected,
    hurry: () => {
      pass.hurry();
      silence.hurry();
    },
    drop: () => deps.socket.drop(),
    close: () => {
      pass.stop();
      silence.stop();
      return client.close();
    },
  };
}

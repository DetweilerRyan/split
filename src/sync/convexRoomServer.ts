import { ConvexClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { z } from 'zod';

import type { RoomId } from '@/domain/room/roomId';
import type { Scheduler } from '@/utils/scheduler';

import type { DroppableSocket } from './droppableSocket';
import { type RoomPassDeps, roomPassKeeper } from './roomPassKeeper';
import { silenceWatch } from './silenceWatch';

// The functions convex/rooms.ts exports, by name. Convex can generate these from the deployed
// functions, but only through its CLI, so a fresh checkout would fail its type check until it ran.
const versionOf = makeFunctionReference<
  'query',
  { readonly roomId: RoomId },
  { readonly rev: number; readonly vector: ArrayBuffer }
>('rooms:version');
const missingFrom = makeFunctionReference<
  'query',
  { readonly roomId: RoomId; readonly vector: ArrayBuffer },
  ArrayBuffer
>('rooms:missing');
const takeUpdate = makeFunctionReference<
  'mutation',
  { readonly roomId: RoomId; readonly update: ArrayBuffer },
  null
>('rooms:take');

const listHere = makeFunctionReference<
  'query',
  { readonly roomId: RoomId; readonly phone: string },
  readonly Here[]
>('here:list');
const sayHere = makeFunctionReference<
  'mutation',
  { readonly roomId: RoomId; readonly phone: string; readonly person: string | null },
  null
>('here:say');
const sayAway = makeFunctionReference<
  'mutation',
  { readonly roomId: RoomId; readonly phone: string },
  null
>('here:away');

/**
 * A phone on a room's list, and the id of the person on it, or null before it says. `phone` is its
 * id, or null for a phone of another browser's. `mine` is true for the asking phone's own row. `away` is true while its page is hidden.
 */
export type Here = {
  readonly phone: string | null;
  readonly person: string | null;
  readonly mine: boolean;
  readonly away: boolean;
};

/**
 * How many times the server's copy of a room's document has changed, and that copy's Yjs state
 * vector. A state vector doesn't count what was deleted, so `rev` is what says there's news.
 */
export type RoomVersion = { readonly rev: number; readonly vector: Readonly<Uint8Array> };

/** The server's copy of a room's Yjs document, as a phone syncs with it. */
export type RoomServer = {
  /** Calls `onVersion` with the server's version now, and each time it changes. Returns a stop. */
  readonly watchVersion: (
    onVersion: (version: RoomVersion) => void,
    onError: (error: unknown) => void,
  ) => () => void;
  /** What a document with the state vector `vector` lacks of the server's, as one Yjs update. */
  readonly missing: (vector: Readonly<Uint8Array>) => Promise<Uint8Array>;
  /** Has the server merge a Yjs update into its copy. */
  readonly take: (update: Readonly<Uint8Array>) => Promise<void>;
};

/** Convex carries bytes as an `ArrayBuffer`, and Yjs reads and writes a `Uint8Array`. */
function bufferOf(bytes: Readonly<Uint8Array>): ArrayBuffer {
  return bytes.slice().buffer;
}

/** The room's server, and who it says is in the room. */
export type ConvexRoom = RoomServer & {
  /**
   * Calls `onHere` with the phones in the room now, as `phone` is given them, and each time that
   * changes. Returns a stop.
   */
  readonly watchHere: (
    phone: string,
    onHere: (here: readonly Here[]) => void,
    onError: (error: unknown) => void,
  ) => () => void;
  /** Says `phone` is in the room, as `person`. */
  readonly sayHere: (phone: string, person: string | null) => Promise<void>;
  /** Says `phone`'s page is hidden. The server lists it as away for 2 minutes, then takes it off. */
  readonly sayAway: (phone: string) => Promise<void>;
  /**
   * Takes `phone` off the list at once, as its page closes. One that can't say so goes once it's been
   * quiet. It's a request of its own, since a closing page's connection sends nothing more.
   */
  readonly leave: (phone: string) => Promise<void>;
  /** Whether the connection is up. */
  readonly isConnected: () => boolean;
  /** Calls `listener` each time the connection comes up or goes down. Returns a stop. */
  readonly onConnection: (listener: (connected: boolean) => void) => () => void;
  /** Whether a connection is being opened. */
  readonly isConnecting: () => boolean;
  /**
   * Stops waiting longer after each failure, such as once the phone wakes or changes networks: it
   * asks now for a pass it's waiting for, and doubts a silent connection soon.
   */
  readonly hurry: () => void;
  /** Drops the connection, which has gone silent, and has the client open another at once. */
  readonly drop: () => void;
  readonly close: () => Promise<void>;
};

export type ConnectDeps = RoomPassDeps & {
  readonly scheduler: Scheduler;
  readonly socket: DroppableSocket;
  /** Told each time the connection is dropped for going silent. */
  readonly onSilence: () => void;
  /** A random number from 0 up to 1, such as `Math.random` gives. */
  readonly random: () => number;
  /** Sends a request, such as with `fetch`. */
  readonly post: (
    url: string,
    init: {
      readonly method: 'POST';
      readonly keepalive: boolean;
      readonly headers: Readonly<Record<string, string>>;
      readonly body: string;
    },
  ) => Promise<{ readonly ok: boolean; readonly json: () => Promise<unknown> }>;
};

/** What Convex answers a function called by a request of its own, when it ran. */
const ranSchema = z.object({ status: z.literal('success') });

/**
 * Takes a phone off its room's list with a request of its own, which a closing page still sends,
 * where its connection wouldn't. It does nothing with no pass. It fails when the server refuses.
 */
async function leaveOverHttp(
  post: ConnectDeps['post'],
  url: string,
  token: string | null,
  args: { readonly roomId: RoomId; readonly phone: string },
): Promise<void> {
  if (token === null) return;
  // From the deployment's root, whatever slash the address ends in.
  const answer = await post(new URL('/api/mutation', url).href, {
    method: 'POST',
    keepalive: true,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ path: 'here:leave', args, format: 'json' }),
  });
  // A refusal is an answer too, and a function that fails may still answer 200.
  const body = await answer.json().catch(() => null);
  if (!answer.ok || !ranSchema.safeParse(body).success) {
    throw new Error(`The server didn't take the phone off the list: ${JSON.stringify(body)}.`);
  }
}

/**
 * The server's copy of `roomId`, on the Convex deployment at `url`. The connection is the room's
 * own, since a pass opens one room. It reconnects by itself, with a new pass when it needs one.
 * `close` ends it for good.
 */
export function connectToConvex(
  { url, roomId }: { readonly url: string; readonly roomId: RoomId },
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `SocketClass` is the type Convex's client takes, whose sockets have handlers to set.
  deps: ConnectDeps,
): ConvexRoom {
  const pass = roomPassKeeper(deps);
  const silence = silenceWatch({
    scheduler: deps.scheduler,
    random: deps.random,
    // The client holds its connection while it has no pass, and so answers nothing. While it only
    // renews one it still has, the connection carries on, and so does the watch.
    isHeld: () => pass.isWaiting(),
    isOpening: () => deps.socket.isConnecting(),
    onSilence: () => {
      deps.onSilence();
      deps.socket.drop();
    },
  });
  deps.socket.onOpen(() => silence.opened());
  deps.socket.onMessage(() => silence.heard());
  // Without `initialAuthTokenReuse` the client asks for two passes each time it opens a room.
  const client = new ConvexClient(url, {
    initialAuthTokenReuse: true,
    // The client would ask "Leave site?" whenever a request is unanswered, and one is every 10 s.
    // A room's changes are saved on the phone, so nothing is lost by leaving.
    unsavedChangesWarning: false,
    webSocketConstructor: deps.socket.SocketClass,
  });
  async function nextPass(): Promise<string | null> {
    const hadNone = pass.hasExpired();
    const next = await pass.next();
    // What waited for the pass is sent only now, so its answer's time counts from now.
    if (hadNone) silence.startedOver();
    return next;
  }
  function authenticate(): void {
    client.setAuth(nextPass);
  }
  authenticate();
  // The server hangs up on an expired pass, and refuses everything asked with none. The client then
  // waits up to 24 s to try again. So a phone with no pass, or one that ran out as it slept, holds
  // each new connection, as `setAuth` does, until it has one.
  deps.socket.onDial(() => {
    silence.dialled();
    if (pass.hasExpired()) authenticate();
  });
  return {
    watchVersion: (onVersion, onError) => {
      const watch = client.onUpdate(
        versionOf,
        { roomId },
        ({ rev, vector }) => onVersion({ rev, vector: new Uint8Array(vector) }),
        onError,
      );
      return () => watch.unsubscribe();
    },
    missing: async (vector) => {
      const asked = client.query(missingFrom, { roomId, vector: bufferOf(vector) });
      return new Uint8Array(await silence.during(asked));
    },
    take: async (update) => {
      await silence.during(client.mutation(takeUpdate, { roomId, update: bufferOf(update) }));
    },
    watchHere: (phone, onHere, onError) => {
      const watch = client.onUpdate(listHere, { roomId, phone }, onHere, onError);
      return () => watch.unsubscribe();
    },
    sayHere: async (phone, person) => {
      await silence.during(client.mutation(sayHere, { roomId, phone, person }));
    },
    // Unwatched: a hidden page may be stopped before the answer comes, and has no use for it.
    sayAway: async (phone) => {
      await client.mutation(sayAway, { roomId, phone });
    },
    leave: (phone) => leaveOverHttp(deps.post, url, pass.latest(), { roomId, phone }),
    isConnected: () => client.client.connectionState().isWebSocketConnected,
    onConnection: (listener) => {
      let was = client.client.connectionState().isWebSocketConnected;
      return client.client.subscribeToConnectionState(({ isWebSocketConnected: now }) => {
        if (now === was) return;
        was = now;
        listener(now);
      });
    },
    isConnecting: () => deps.socket.isConnecting(),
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

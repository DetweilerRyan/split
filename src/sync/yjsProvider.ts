import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { type LiveblocksErrorContext, createClient } from '@liveblocks/client';
import { getYjsProviderForRoom } from '@liveblocks/yjs';
import { z } from 'zod';
import type { liveblocksAuthEndpoint } from './liveblocksAuth';
import type { RoomId } from '../domain/room/roomId';
import { storedTextSchema } from '@/utils/schemas/storedText';
import { type Scheduler, timerDelay } from '@/utils/scheduler';
import { ReceiptStore } from './receiptStore';
import {
  type ItemId,
  type ParticipantId,
  type Person,
  parseParticipantId,
} from '../domain/receipt/roomSnapshot';
import {
  type LiveblocksStatus,
  type LostConnectionEvent,
  type RoomSignal,
  nextWhoIsHere,
} from './whoIsHere';

export type RoomProvider = {
  readonly doc: Y.Doc;
  readonly store: ReceiptStore;
  readonly setIdentity: (
    identity: {
      readonly id: ParticipantId;
      readonly name: string;
      readonly colorIdx: number;
    } | null,
  ) => void;
};

/** The IndexedDB database a room's document is persisted in. */
export type IndexedDbName = `splitsmart-p2p-${RoomId}`;

export function indexedDbName(roomId: RoomId): IndexedDbName {
  return `splitsmart-p2p-${roomId}` as const;
}

/**
 * An open room: its provider, and how to close its connection for a while or leave it for good.
 * Each open enters the room once, so each must be left once.
 */
export type OpenRoom = {
  readonly provider: RoomProvider;
  /**
   * Calls `done` once the room's connection has nothing left to do: once Liveblocks has every edit
   * this phone made to the room's document, or has given up connecting, such as when it turned this
   * phone away from a full room. It calls it at once if so, and at most once. Returns a function
   * that stops waiting.
   */
  readonly whenIdle: (done: () => void) => () => void;
  /**
   * Closes the room's connection, so the other phones stop seeing this one, and keeps its
   * document, so `reconnect` picks up where it left off.
   */
  readonly disconnect: () => void;
  /** Opens the room's connection again after `disconnect`, or after Liveblocks gave up on it. */
  readonly reconnect: () => void;
  /**
   * Leaves the room for good. Once every open of it has left, Liveblocks closes its connection and
   * destroys its Yjs provider and document, which closes its IndexedDB persistence.
   */
  readonly leave: () => void;
};

/**
 * Where the Liveblocks client is kept, set on first use. The composition root passes `globalThis`,
 * so it survives Next's Fast Refresh, as it says beside its call.
 */
export type RoomCache = {
  // oxlint-disable-next-line readonly/types -- a slot, set on first use, so every room shares one Liveblocks client.
  __splitLiveblocksClient?: ReturnType<typeof createClient>;
};

/** The values the composition root sets for opening a room. */
export type OpenRoomConfig = {
  /** Liveblocks' address, or `null` for its hosted service. */
  readonly liveblocksBaseUrl: string | null;
  /** How long restoring the room from IndexedDB may take before opening the room fails. */
  readonly restoreWithinMs: number;
};

/** What a room's provider reaches outside itself for. The composition root passes the real ones. */
export type OpenRoomDeps = {
  readonly cache: RoomCache;
  /** Times restoring the room from IndexedDB. */
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** Liveblocks' auth callback, which gets each room's token. */
  readonly auth: ReturnType<typeof liveblocksAuthEndpoint>;
  /** Makes each new item's id. */
  readonly newItemId: () => ItemId;
};

/**
 * The part of a peer's awareness state the peer list shows. A `null` user is a phone that hasn't
 * said who it is yet, as every phone starts. Any peer can set it to anything, so a state that
 * doesn't fit shows as a guest.
 */
const peerState = z
  .object({
    user: z
      .object({
        id: z.unknown().optional(),
        name: z.string().optional(),
        color: z.string().optional(),
      })
      .nullable()
      .optional(),
  })
  .catch({});
const participantColors = [
  '#4f46e5',
  '#059669',
  '#d97706',
  '#e11d48',
  '#7c3aed',
  '#0891b2',
  '#c026d3',
] as const;

/**
 * The room's Liveblocks room, entered without connecting, and the Yjs provider over it. Every room
 * shares one Liveblocks client, which gets each room's token from the app's token route.
 */
function enterLiveblocksRoom(roomId: RoomId, liveblocksBaseUrl: string | null, deps: OpenRoomDeps) {
  deps.cache.__splitLiveblocksClient ??= createClient({
    authEndpoint: deps.auth,
    ...(liveblocksBaseUrl !== null ? { baseUrl: liveblocksBaseUrl } : {}),
  });
  const { room, leave } = deps.cache.__splitLiveblocksClient.enterRoom(roomId, {
    autoConnect: false,
    initialPresence: { user: null },
  });
  return { room, leave, yjs: getYjsProviderForRoom(room) };
}

/** What the room reads and sets of Liveblocks' awareness. */
type PeerAwareness = {
  readonly getStates: () => ReadonlyMap<number, unknown>;
  readonly on: (event: 'change', listener: () => void) => void;
  readonly setLocalStateField: (field: 'user', user: SharedUser | null) => void;
};

/** The user a peer shares through its awareness: its identity, with the color it's shown in. */
type SharedUser = NonNullable<Parameters<RoomProvider['setIdentity']>[0]> & {
  readonly color: (typeof participantColors)[number] | undefined;
};

/**
 * What the room reads of an error the Liveblocks room reports: what it's about, and for an error
 * of its connection, the code Liveblocks closed it with.
 */
type LiveblocksRoomError = {
  readonly context:
    | { readonly type: 'ROOM_CONNECTION_ERROR'; readonly code: number }
    | { readonly type: Exclude<LiveblocksErrorContext['type'], 'ROOM_CONNECTION_ERROR'> };
};

/**
 * What the room reads of the Liveblocks room: its status, when it loses its connection, and the
 * errors it reports, such as a full room's.
 */
type LiveblocksRoom = {
  readonly getStatus: () => LiveblocksStatus;
  readonly subscribe: {
    (event: 'status', listener: (status: LiveblocksStatus) => void): () => void;
    (event: 'lost-connection', listener: (event: LostConnectionEvent) => void): unknown;
    (event: 'error', listener: (error: LiveblocksRoomError) => void): unknown;
  };
};

/**
 * The other people in the room, as their awareness states read now, leaving out this phone's own,
 * the state `selfId`, the document's client id, is shared under, and any phone that hasn't said who
 * it is yet, so a newcomer stays out of presence until they've joined. A state that doesn't fit
 * shows as a guest.
 */
function othersIn(awareness: PeerAwareness, selfId: number): readonly Person[] {
  return Array.from(awareness.getStates().entries())
    .filter(([clientId]) => clientId !== selfId)
    .flatMap(([clientId, state]) => {
      const { user } = peerState.parse(state);
      if (user === null) return [];
      const participantId = parseParticipantId(user?.id);
      return [
        {
          id: String(clientId),
          name: storedTextSchema('Guest').parse(user?.name),
          ...(user?.color !== undefined && user.color !== '' ? { color: user.color } : {}),
          ...(participantId !== null ? { participantId } : {}),
        },
      ];
    });
}

/**
 * Keeps the store's `whoIsHere` in step with Liveblocks: its status, its `lost-connection` events,
 * its connection's errors and the awareness, now and as each changes. It reads the awareness
 * afresh on each, since the awareness says nothing when Liveblocks forgets the others on losing
 * the connection.
 */
function followWhoIsHere(
  room: LiveblocksRoom,
  awareness: PeerAwareness,
  selfId: number,
  store: Pick<ReceiptStore, 'getSnapshot' | 'setWhoIsHere'>,
) {
  function update(signal: RoomSignal) {
    const others = othersIn(awareness, selfId);
    store.setWhoIsHere(nextWhoIsHere(store.getSnapshot().whoIsHere, signal, others));
  }
  update({ kind: 'status', status: room.getStatus() });
  room.subscribe('status', (status) => update({ kind: 'status', status }));
  room.subscribe('lost-connection', (event) => update({ kind: 'lostConnection', event }));
  room.subscribe('error', (error) => {
    // The room's other errors, such as a comment's, say nothing about its connection.
    if (error.context.type === 'ROOM_CONNECTION_ERROR') {
      update({ kind: 'connectionError', code: error.context.code });
    }
  });
  awareness.on('change', () => update({ kind: 'awarenessChanged' }));
}

/**
 * Waits for `persistence` to restore the room's document. It rejects if the database can't be
 * opened, such as in a private window that refuses IndexedDB: y-indexeddb's `whenSynced` only ever
 * resolves, so a failure to open would otherwise leave the room loading for good. lib0's `openDB`
 * rejects with an `Error` whose message is the browser's error, which becomes the cause.
 */
async function restored(
  persistence: Readonly<Pick<IndexeddbPersistence, '_db' | 'whenSynced'>>,
  name: IndexedDbName,
) {
  try {
    await persistence._db;
  } catch (cause) {
    throw new Error(`Could not open the room's IndexedDB database "${name}".`, { cause });
  }
  await persistence.whenSynced;
}

/**
 * Restores the room's document from its IndexedDB database. It rejects if that fails, or takes
 * longer than `withinMs`, such as when another tab blocks the database or a transaction never
 * finishes. Then it stops the persistence, so the database closes if it opens later.
 */
async function restoreInTime(
  roomId: RoomId,
  doc: Y.Doc,
  withinMs: number,
  scheduler: Pick<Scheduler, 'after'>,
) {
  const name = indexedDbName(roomId);
  const persistence = new IndexeddbPersistence(name, doc);
  let stopTimer: (() => void) | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    stopTimer = scheduler.after(withinMs, () => {
      reject(
        new Error(
          `The room's IndexedDB database "${name}" didn't restore within "${String(withinMs)}" ms.`,
        ),
      );
    });
  });
  try {
    await Promise.race([restored(persistence, name), late]);
  } catch (error) {
    // Destroyed here rather than with the doc, so its promise is one we hold. It rejects only with
    // the database's own failure: thrown on below as the cause, or, after a timeout, reported by the
    // unhandled rejection y-indexeddb's constructor leaves on the same promise, which nothing can
    // catch. A second report would say nothing new.
    persistence.destroy().catch(() => {});
    throw error;
  } finally {
    stopTimer?.();
  }
}

/**
 * Keeps the store's `copy` in step with the room's document: `saved` when IndexedDB restored a copy
 * this phone kept, and `current` once Liveblocks has synced it, which it never undoes. Liveblocks'
 * Yjs provider is `loading` until its first sync since the room opened.
 */
function followCopy(doc: Y.Doc, yjs: YjsSyncStatus, store: Pick<ReceiptStore, 'setCopy'>): void {
  // A document nothing was ever written to has an empty state vector, which encodes as one byte.
  store.setCopy(Y.encodeStateVector(doc).byteLength > 1 ? 'saved' : 'none');
  function check() {
    if (yjs.getStatus() === 'loading') return;
    yjs.off('status', check);
    store.setCopy('current');
  }
  yjs.on('status', check);
  check();
}

/** What the room reads of the Yjs provider's sync status. */
type YjsSyncStatus = {
  readonly getStatus: () => 'loading' | 'synchronizing' | 'synchronized';
  readonly on: (event: 'status', listener: (status: string) => void) => void;
  readonly off: (event: 'status', listener: (status: string) => void) => void;
};

/**
 * Calls `done` once `yjs` says Liveblocks has every edit this phone made, at once if it has. A
 * room that has never synced since it opened is `loading`, and may hold edits made offline, so it
 * waits too. Returns a function that stops waiting.
 */
function whenIdle(
  room: Pick<LiveblocksRoom, 'getStatus' | 'subscribe'>,
  yjs: YjsSyncStatus,
  done: () => void,
): () => void {
  // `disconnected` is Liveblocks giving up for good, as `whoIsHere.ts` says; this module's own
  // `disconnect` leaves the room `initial`.
  function idle() {
    return yjs.getStatus() === 'synchronized' || room.getStatus() === 'disconnected';
  }
  if (idle()) {
    done();
    return () => {};
  }
  let unsubscribe: (() => void) | undefined;
  function stop() {
    yjs.off('status', check);
    unsubscribe?.();
  }
  function check() {
    if (!idle()) return;
    stop();
    done();
  }
  yjs.on('status', check);
  unsubscribe = room.subscribe('status', check);
  return stop;
}

/**
 * The room at `roomId`, restored from IndexedDB and then connected, through the Liveblocks server
 * at `liveblocksBaseUrl`, such as the local dev server, or Liveblocks' own when it's `null`. Each
 * call enters the room afresh, so its caller keeps one open per room, and leaves it once done. A
 * setup that fails, such as when IndexedDB can't be opened, leaves the room before it rejects, so
 * the next call starts again.
 */
export async function openRoom(
  roomId: RoomId,
  config: OpenRoomConfig,
  deps: OpenRoomDeps,
): Promise<OpenRoom> {
  // Checked before entering the room, so a delay no timer keeps fails before anything is opened.
  timerDelay(config.restoreWithinMs);
  const liveblocks = enterLiveblocksRoom(roomId, config.liveblocksBaseUrl, deps);
  const doc = liveblocks.yjs.getYDoc();
  try {
    await restoreInTime(roomId, doc, config.restoreWithinMs, deps.scheduler);
  } catch (error) {
    liveblocks.leave();
    throw error;
  }

  const store = new ReceiptStore(doc, deps.newItemId);
  followCopy(doc, liveblocks.yjs, store);
  const { awareness } = liveblocks.yjs;
  followWhoIsHere(liveblocks.room, awareness, doc.clientID, store);
  liveblocks.room.connect();

  return {
    provider: {
      doc,
      store,
      setIdentity: (identity) => {
        awareness.setLocalStateField(
          'user',
          identity !== null
            ? {
                ...identity,
                color: participantColors[identity.colorIdx % participantColors.length],
              }
            : null,
        );
      },
    },
    whenIdle: (done) => whenIdle(liveblocks.room, liveblocks.yjs, done),
    disconnect: () => liveblocks.room.disconnect(),
    reconnect: () => liveblocks.room.connect(),
    leave: liveblocks.leave,
  };
}

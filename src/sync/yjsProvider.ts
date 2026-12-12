import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';
import { type LiveblocksErrorContext, createClient } from '@liveblocks/client';
import { getYjsProviderForRoom } from '@liveblocks/yjs';
import { z } from 'zod';
import type { liveblocksAuthEndpoint } from './liveblocksAuth';
import type { RoomId } from '../domain/room/roomId';
import { storedTextSchema } from '@/utils/schemas/storedText';
import { ReceiptStore } from './receiptStore';
import type { ItemId, ParticipantId, Person } from '../domain/receipt/roomSnapshot';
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
 * Where the room providers and the Liveblocks client are kept, set on first use. The composition
 * root passes `globalThis`, so they survive Next's Fast Refresh, as it says beside its call.
 */
export type RoomCache = {
  // oxlint-disable-next-line readonly/types -- a cache, set on first use, that getRoomProvider adds to and removes from in place.
  __splitRoomProviders?: Map<RoomId, Promise<RoomProvider>>;
  // oxlint-disable-next-line readonly/types -- a slot, set on first use, so every room shares one Liveblocks client.
  __splitLiveblocksClient?: ReturnType<typeof createClient>;
};

/** What a room's provider reaches outside itself for. The composition root passes the real ones. */
export type GetRoomProviderDeps = {
  readonly cache: RoomCache;
  /** Liveblocks' auth callback, which gets each room's token. */
  readonly auth: ReturnType<typeof liveblocksAuthEndpoint>;
  /** Makes each new item's id. */
  readonly newItemId: () => ItemId;
};

/**
 * The part of a peer's awareness state the peer list shows. Any peer can set it to anything, so a
 * state that doesn't fit shows as a guest.
 */
const peerState = z
  .object({
    user: z.object({ name: z.string().optional(), color: z.string().optional() }).optional(),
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
function enterLiveblocksRoom(
  roomId: RoomId,
  liveblocksBaseUrl: string | null,
  deps: GetRoomProviderDeps,
) {
  deps.cache.__splitLiveblocksClient ??= createClient({
    authEndpoint: deps.auth,
    ...(liveblocksBaseUrl !== null ? { baseUrl: liveblocksBaseUrl } : {}),
  });
  const { room } = deps.cache.__splitLiveblocksClient.enterRoom(roomId, {
    autoConnect: false,
    initialPresence: { user: null },
  });
  return { room, yjs: getYjsProviderForRoom(room) };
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
    (event: 'status', listener: (status: LiveblocksStatus) => void): unknown;
    (event: 'lost-connection', listener: (event: LostConnectionEvent) => void): unknown;
    (event: 'error', listener: (error: LiveblocksRoomError) => void): unknown;
  };
};

/**
 * The other people in the room, as their awareness states read now, leaving out this phone's own,
 * the state `selfId`, the document's client id, is shared under. A state that doesn't fit shows as
 * a guest.
 */
function othersIn(awareness: PeerAwareness, selfId: number): readonly Person[] {
  return Array.from(awareness.getStates().entries())
    .filter(([clientId]) => clientId !== selfId)
    .map(([clientId, state]) => {
      const { user } = peerState.parse(state);
      return {
        id: String(clientId),
        name: storedTextSchema('Guest').parse(user?.name),
        ...(user?.color !== undefined && user.color !== '' ? { color: user.color } : {}),
      };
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

async function createProvider(
  roomId: RoomId,
  liveblocksBaseUrl: string | null,
  deps: GetRoomProviderDeps,
): Promise<RoomProvider> {
  const liveblocks = enterLiveblocksRoom(roomId, liveblocksBaseUrl, deps);
  const doc = liveblocks.yjs.getYDoc();
  const persistence = new IndexeddbPersistence(indexedDbName(roomId), doc);
  await persistence.whenSynced;

  const store = new ReceiptStore(doc, deps.newItemId);
  const { awareness } = liveblocks.yjs;
  followWhoIsHere(liveblocks.room, awareness, doc.clientID, store);
  liveblocks.room.connect();

  return {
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
  };
}

/**
 * The provider of the room at `roomId`, made on first use through `deps`, and kept in its cache.
 * It connects to the Liveblocks server at `liveblocksBaseUrl`, such as the local dev server, or to
 * Liveblocks' own when it's `null`. A setup that fails is dropped from the cache, so the next call
 * tries again.
 */
export function getRoomProvider(
  roomId: RoomId,
  liveblocksBaseUrl: string | null,
  deps: GetRoomProviderDeps,
): Promise<RoomProvider> {
  const providers = (deps.cache.__splitRoomProviders ??= new Map<RoomId, Promise<RoomProvider>>());
  let provider = providers.get(roomId);
  if (provider === undefined) {
    provider = createProvider(roomId, liveblocksBaseUrl, deps).catch((error: unknown) => {
      providers.delete(roomId);
      throw error;
    });
    providers.set(roomId, provider);
  }
  return provider;
}

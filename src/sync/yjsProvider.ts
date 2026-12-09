import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';
import { createClient } from '@liveblocks/client';
import { getYjsProviderForRoom } from '@liveblocks/yjs';
import { z } from 'zod';
import type { liveblocksAuthEndpoint } from './liveblocksAuth';
import type { RoomId } from '../domain/room/roomId';
import { storedTextSchema } from '@/utils/schemas/storedText';
import { ReceiptStore } from './receiptStore';
import type { ItemId, ParticipantId, RoomSnapshot } from '../domain/receipt/roomSnapshot';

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
export type RoomPlatform = {
  readonly cache: RoomCache;
  /** The Liveblocks server to connect to, such as the local dev server, or `null` for Liveblocks'. */
  readonly liveblocksBaseUrl: string | null;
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
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's cache is set on first use, in place, so it can't be readonly.
function enterLiveblocksRoom(roomId: RoomId, platform: RoomPlatform) {
  const baseUrl = platform.liveblocksBaseUrl;
  platform.cache.__splitLiveblocksClient ??= createClient({
    authEndpoint: platform.auth,
    ...(baseUrl !== null ? { baseUrl } : {}),
  });
  const { room } = platform.cache.__splitLiveblocksClient.enterRoom(roomId, {
    autoConnect: false,
    initialPresence: { user: null },
  });
  return { room, yjs: getYjsProviderForRoom(room) };
}

/**
 * Shows the Liveblocks room's connection status in the store, now and as it changes, and returns
 * the awareness peers share their states through.
 */
function followLiveblocks(
  liveblocks: {
    readonly room: {
      readonly getStatus: () => string;
      readonly subscribe: (event: 'status', listener: (status: string) => void) => unknown;
    };
    readonly yjs: { readonly awareness: PeerAwareness };
  },
  store: Pick<ReceiptStore, 'setConnection'>,
): PeerAwareness {
  function updateStatus(status: string) {
    store.setConnection({
      status:
        status === 'connected'
          ? 'connected'
          : status === 'reconnecting'
            ? 'reconnecting'
            : status === 'disconnected'
              ? 'disconnected'
              : 'connecting',
    });
  }
  updateStatus(liveblocks.room.getStatus());
  liveblocks.room.subscribe('status', updateStatus);
  return liveblocks.yjs.awareness;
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

/** Keeps the store's list of peers in step with the states they share through `awareness`. */
function showPeers(awareness: PeerAwareness, store: Pick<ReceiptStore, 'setPeers'>) {
  function updatePeers() {
    const peers: RoomSnapshot['peers'] = Array.from(awareness.getStates().entries()).map(
      ([clientId, state]) => {
        const { user } = peerState.parse(state);
        return {
          id: String(clientId),
          name: storedTextSchema('Guest').parse(user?.name),
          ...(user?.color !== undefined && user.color !== '' ? { color: user.color } : {}),
        };
      },
    );
    store.setPeers(peers);
  }
  awareness.on('change', updatePeers);
  updatePeers();
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's cache is set on first use, in place, so it can't be readonly.
async function createProvider(roomId: RoomId, platform: RoomPlatform): Promise<RoomProvider> {
  const liveblocks = enterLiveblocksRoom(roomId, platform);
  const doc = liveblocks.yjs.getYDoc();
  const persistence = new IndexeddbPersistence(indexedDbName(roomId), doc);
  await persistence.whenSynced;

  const store = new ReceiptStore(doc, platform.newItemId);
  const awareness = followLiveblocks(liveblocks, store);
  showPeers(awareness, store);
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
 * The provider of the room at `roomId`, made on first use through `platform`, and kept in its
 * cache. A setup that fails is dropped from the cache, so the next call tries again.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the platform's cache is set on first use, in place, so it can't be readonly.
export function getRoomProvider(roomId: RoomId, platform: RoomPlatform): Promise<RoomProvider> {
  const providers = (platform.cache.__splitRoomProviders ??= new Map<
    RoomId,
    Promise<RoomProvider>
  >());
  let provider = providers.get(roomId);
  if (provider === undefined) {
    provider = createProvider(roomId, platform).catch((error: unknown) => {
      providers.delete(roomId);
      throw error;
    });
    providers.set(roomId, provider);
  }
  return provider;
}

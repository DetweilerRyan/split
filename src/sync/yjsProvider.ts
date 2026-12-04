import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';
import { createClient } from '@liveblocks/client';
import { getYjsProviderForRoom } from '@liveblocks/yjs';
import { z } from 'zod';
import { publicEnv } from '../env';
import { liveblocksAuthEndpoint } from './liveblocksAuth';
import { hydrateFromSeed } from './seedCodec';
import type { ReceiptSeed } from '../domain/receipt/receiptSeed';
import type { RoomId } from '../domain/room/roomId';
import { storedTextSchema } from '@/utils/schemas/storedText';
import { ReceiptStore } from './receiptStore';
import type { ParticipantId, RoomSnapshot } from '../domain/receipt/roomSnapshot';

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

type ProviderRegistry = typeof globalThis & {
  // oxlint-disable-next-line readonly/types -- a global cache, set on first use, that getRoomProvider adds to and removes from in place.
  __splitRoomProviders?: Map<RoomId, Promise<RoomProvider>>;
  // oxlint-disable-next-line readonly/types -- a global slot, set on first use, so every room shares one Liveblocks client.
  __splitLiveblocksClient?: ReturnType<typeof createClient>;
};

const providerRegistry: ProviderRegistry = globalThis;
/**
 * The part of a peer's awareness state the peer list shows. Any peer can set it to anything, so a
 * state that doesn't fit shows as a guest.
 */
const peerState = z
  .object({
    user: z.object({ name: z.string().optional(), color: z.string().optional() }).optional(),
  })
  .catch({});
const providers =
  providerRegistry.__splitRoomProviders ??
  (providerRegistry.__splitRoomProviders = new Map<RoomId, Promise<RoomProvider>>());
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
function enterLiveblocksRoom(roomId: RoomId) {
  const baseUrl = publicEnv.liveblocksBaseUrl;
  providerRegistry.__splitLiveblocksClient ??= createClient({
    authEndpoint: liveblocksAuthEndpoint(),
    ...(baseUrl !== null ? { baseUrl } : {}),
  });
  const { room } = providerRegistry.__splitLiveblocksClient.enterRoom(roomId, {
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

async function createProvider(roomId: RoomId, seed: ReceiptSeed | null): Promise<RoomProvider> {
  const liveblocks = enterLiveblocksRoom(roomId);
  const doc = liveblocks.yjs.getYDoc();
  const persistence = new IndexeddbPersistence(indexedDbName(roomId), doc);
  await persistence.whenSynced;

  const items = doc.getMap<unknown>('items');
  if (seed !== null && items.size === 0) {
    hydrateFromSeed(doc, seed);
  }

  const store = new ReceiptStore(doc);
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

export function getRoomProvider(
  roomId: RoomId,
  seed: ReceiptSeed | null = null,
): Promise<RoomProvider> {
  let provider = providers.get(roomId);
  if (provider === undefined) {
    provider = createProvider(roomId, seed).catch((error: unknown) => {
      providers.delete(roomId);
      throw error;
    });
    providers.set(roomId, provider);
  }
  return provider;
}

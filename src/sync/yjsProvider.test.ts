import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { participantIdSchema } from '../domain/receipt/roomSnapshot';
import { roomIdSchema } from '../domain/room/roomId';
import { indexedDbName, webrtcRoomName } from './yjsProvider';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getYjsProviderForRoom: vi.fn(),
  IndexeddbPersistence: vi.fn(),
  WebrtcProvider:
    vi.fn<
      (room: string, doc: Y.Doc, options: { readonly signaling: readonly string[] }) => unknown
    >(),
}));

vi.mock('@liveblocks/client', () => ({ createClient: mocks.createClient }));
vi.mock('@liveblocks/yjs', () => ({ getYjsProviderForRoom: mocks.getYjsProviderForRoom }));
vi.mock('y-indexeddb', () => ({ IndexeddbPersistence: mocks.IndexeddbPersistence }));
vi.mock('y-webrtc', () => ({ WebrtcProvider: mocks.WebrtcProvider }));

type ProviderRegistry = typeof globalThis & {
  // oxlint-disable-next-line readonly/types -- each test deletes the global cache, so the module under test starts without one.
  __splitRoomProviders?: ReadonlyMap<string, Promise<unknown>>;
  // oxlint-disable-next-line readonly/types -- each test deletes the global client, as for the cache above.
  __splitLiveblocksClient?: unknown;
};

const registry = globalThis as ProviderRegistry;

describe('room sync provider selection', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete registry.__splitRoomProviders;
    delete registry.__splitLiveblocksClient;
    mocks.IndexeddbPersistence.mockImplementation(function () {
      return { whenSynced: Promise.resolve() };
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete registry.__splitRoomProviders;
    delete registry.__splitLiveblocksClient;
  });

  it('uses Liveblocks Yjs when a public key is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', 'pk_test');
    const doc = new Y.Doc();
    const states = new Map([
      [1, { user: { id: 'peer-1', name: 'Peer' } }],
      [2, { user: { id: 'peer-1', name: 'Duplicate identity' } }],
      [3, { user: { name: 'Missing id' } }],
    ]);
    let onAwarenessChange: (() => void) | undefined;
    const awareness = {
      getStates: () => states,
      on: vi.fn((_event: string, listener: () => void) => {
        onAwarenessChange = listener;
      }),
      setLocalStateField: vi.fn(),
    };
    let onRoomStatus:
      | ((status: 'initial' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void)
      | undefined;
    const room = {
      getStatus: () => 'connecting' as const,
      subscribe: vi.fn(
        (
          _event: string,
          listener: (
            status: 'initial' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected',
          ) => void,
        ) => {
          onRoomStatus = listener;
          return vi.fn();
        },
      ),
      connect: vi.fn(() => {
        expect(doc.getMap('meta').get('title')).toBe('Restored locally');
        expect(doc.getMap('items').has('seed-item')).toBe(true);
        onRoomStatus?.('connected');
      }),
    };
    const client = { enterRoom: vi.fn(() => ({ room, leave: vi.fn() })) };
    let completePersistence!: () => void;
    const whenSynced = new Promise<void>((resolve) => {
      completePersistence = resolve;
    });
    mocks.IndexeddbPersistence.mockImplementation(function (_name: string, persistedDoc: Y.Doc) {
      persistedDoc.getMap('meta').set('title', 'Restored locally');
      return { whenSynced };
    });
    mocks.createClient.mockReturnValue(client);
    mocks.getYjsProviderForRoom.mockReturnValue({ getYDoc: () => doc, awareness });

    const { getRoomProvider } = await import('./yjsProvider');
    const seed = receiptSeedSchema.parse({
      title: 'Link title',
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [],
      items: [{ id: 'seed-item', name: 'Seed item', en: 'Seed item', eur: 1 }],
    });
    const providerPromise = getRoomProvider(roomIdSchema.parse('split-lb'), seed);
    expect(getRoomProvider(roomIdSchema.parse('split-lb'))).toBe(providerPromise);

    expect(mocks.createClient).toHaveBeenCalledWith({ publicApiKey: 'pk_test' });
    expect(client.enterRoom).toHaveBeenCalledWith('split-lb', {
      autoConnect: false,
      initialPresence: { user: null },
    });
    expect(mocks.getYjsProviderForRoom).toHaveBeenCalledWith(room);
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledWith('splitsmart-p2p-split-lb', doc);
    expect(room.connect).not.toHaveBeenCalled();

    completePersistence();
    const provider = await providerPromise;

    expect(provider.doc).toBe(doc);
    expect(room.connect).toHaveBeenCalledOnce();
    expect(room.subscribe).toHaveBeenCalledWith('status', expect.any(Function));
    expect(provider.store.getSnapshot().connection).toEqual({
      provider: 'Liveblocks',
      status: 'connected',
    });
    expect(provider.store.getSnapshot().title).toBe('Restored locally');
    expect(provider.store.getSnapshot().items.map((item) => item.id)).toEqual(['seed-item']);
    expect(provider.store.getSnapshot().peers).toEqual([
      { id: '1', name: 'Peer' },
      { id: '2', name: 'Duplicate identity' },
      { id: '3', name: 'Missing id' },
    ]);
    expect(mocks.WebrtcProvider).not.toHaveBeenCalled();

    states.set(4, { user: { id: 'peer-2', name: 'Another peer' } });
    onAwarenessChange?.();
    expect(provider.store.getSnapshot().peers).toEqual([
      { id: '1', name: 'Peer' },
      { id: '2', name: 'Duplicate identity' },
      { id: '3', name: 'Missing id' },
      { id: '4', name: 'Another peer' },
    ]);
    states.delete(1);
    states.delete(2);
    states.delete(3);
    states.delete(4);
    onAwarenessChange?.();
    expect(provider.store.getSnapshot().peers).toEqual([]);

    onRoomStatus?.('disconnected');
    expect(provider.store.getSnapshot().connection.status).toBe('disconnected');
    provider.setIdentity({
      id: participantIdSchema.parse('p-person'),
      name: 'Person',
      colorIdx: 0,
    });
    expect(awareness.setLocalStateField).toHaveBeenCalledWith(
      'user',
      expect.objectContaining({ id: 'p-person', name: 'Person', color: '#4f46e5' }),
    );
    provider.setIdentity(null);
    expect(awareness.setLocalStateField).toHaveBeenLastCalledWith('user', null);
    doc.destroy();
  });

  it('keeps new rooms empty and uses WebRTC when no Liveblocks key is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', '');
    const doc = new Y.Doc();
    let completePersistence!: () => void;
    const whenSynced = new Promise<void>((resolve) => {
      completePersistence = resolve;
    });
    const awareness = {
      getStates: () => new Map([[1, { user: { name: 'Same person' } }]]),
      on: vi.fn(),
      setLocalStateField: vi.fn(),
    };
    let onWebrtcStatus: ((status: { readonly connected: boolean }) => void) | undefined;
    const webrtcProvider = {
      awareness,
      on: vi.fn((_event: string, listener: (status: { readonly connected: boolean }) => void) => {
        onWebrtcStatus = listener;
      }),
    };
    mocks.IndexeddbPersistence.mockImplementation(function () {
      return { whenSynced };
    });
    mocks.WebrtcProvider.mockImplementation(function () {
      return webrtcProvider;
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const providerPromise = getRoomProvider(roomIdSchema.parse('split-p2p'));

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.getYjsProviderForRoom).not.toHaveBeenCalled();
    expect(mocks.WebrtcProvider).not.toHaveBeenCalled();

    completePersistence();
    const provider = await providerPromise;

    expect(mocks.WebrtcProvider).toHaveBeenCalledWith(
      'splitsmart-p2p-room-split-p2p',
      expect.any(Y.Doc),
      expect.objectContaining<{ readonly signaling: unknown }>({ signaling: expect.any(Array) }),
    );
    expect(provider.store.getSnapshot().items).toEqual([]);
    expect(provider.store.getSnapshot().participants).toEqual([]);
    expect(provider.store.getSnapshot().connection).toEqual({
      provider: 'WebRTC',
      status: 'connecting',
    });
    expect(provider.store.getSnapshot().peers).toEqual([{ id: '1', name: 'Same person' }]);
    expect(provider.doc).toBe(mocks.IndexeddbPersistence.mock.calls[0]?.[1]);
    expect(provider.doc).toBe(mocks.WebrtcProvider.mock.calls[0]?.[1]);
    onWebrtcStatus?.({ connected: true });
    expect(provider.store.getSnapshot().connection.status).toBe('connected');
    onWebrtcStatus?.({ connected: false });
    expect(provider.store.getSnapshot().connection.status).toBe('disconnected');
    doc.destroy();
  });

  it('does not apply a legacy seed to a room that already has items', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', '');
    let persistedDoc: Y.Doc | undefined;
    mocks.IndexeddbPersistence.mockImplementation(function (_name: string, doc: Y.Doc) {
      const item = new Y.Map<unknown>();
      item.set('id', 'existing-item');
      item.set('name', 'Existing item');
      item.set('en', 'Existing item');
      item.set('eur', 2);
      item.set('order', 0);
      doc.getMap('items').set('existing-item', item);
      doc.getMap('meta').set('title', 'Existing room');
      persistedDoc = doc;
      return { whenSynced: Promise.resolve() };
    });
    mocks.WebrtcProvider.mockImplementation(function () {
      return {
        awareness: {
          getStates: () => new Map(),
          on: vi.fn(),
          setLocalStateField: vi.fn(),
        },
        on: vi.fn(),
      };
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(
      roomIdSchema.parse('split-data'),
      receiptSeedSchema.parse({
        title: 'Link title',
        cardTipEur: 0,
        cashTipEur: 0,
        bankUsd: 0,
        roster: ['Link participant'],
        items: [{ id: 'seed-item', name: 'Seed item', en: 'Seed item', eur: 1 }],
      }),
    );

    expect(provider.store.getSnapshot().title).toBe('Existing room');
    expect(provider.store.getSnapshot().items.map(({ id }) => id)).toEqual(['existing-item']);
    expect(provider.store.getSnapshot().participants).toEqual([]);
    persistedDoc?.destroy();
  });

  async function signalingUsedWith(configured: string) {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_WEBRTC_SIGNALING_URLS', configured);
    mocks.WebrtcProvider.mockImplementation(function () {
      return {
        awareness: { getStates: () => new Map(), on: vi.fn(), setLocalStateField: vi.fn() },
        on: vi.fn(),
      };
    });
    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(roomIdSchema.parse('split-sig'));
    provider.doc.destroy();
    return mocks.WebrtcProvider.mock.calls[0]?.[2].signaling;
  }

  it('signals through the public servers when no signaling URLs are configured', async () => {
    expect(await signalingUsedWith('')).toEqual([
      'wss://signaling.yjs.dev',
      'wss://y-webrtc-eu.fly.dev',
    ]);
  });

  it('signals through the configured servers, separated by commas', async () => {
    expect(await signalingUsedWith(' ws://localhost:4444 , ws://localhost:4445,')).toEqual([
      'ws://localhost:4444',
      'ws://localhost:4445',
    ]);
  });

  it('falls back to the public servers when the configured list is blank', async () => {
    expect(await signalingUsedWith(' , ')).toEqual([
      'wss://signaling.yjs.dev',
      'wss://y-webrtc-eu.fly.dev',
    ]);
  });

  it.each([
    ['initial', 'connecting'],
    ['connecting', 'connecting'],
    ['connected', 'connected'],
    ['reconnecting', 'reconnecting'],
    ['disconnected', 'disconnected'],
  ] as const)('shows a Liveblocks room that is %s as %s', async (status, shown) => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', 'pk_test');
    const doc = new Y.Doc();
    const room = { getStatus: () => status, subscribe: vi.fn(), connect: vi.fn() };
    mocks.createClient.mockReturnValue({ enterRoom: () => ({ room, leave: vi.fn() }) });
    mocks.getYjsProviderForRoom.mockReturnValue({
      getYDoc: () => doc,
      awareness: { getStates: () => new Map(), on: vi.fn(), setLocalStateField: vi.fn() },
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(roomIdSchema.parse('split-st'));

    expect(provider.store.getSnapshot().connection).toEqual({
      provider: 'Liveblocks',
      status: shown,
    });
    doc.destroy();
  });

  it('connects Liveblocks through the configured server, such as the local dev server', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', 'pk_localdev');
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_BASE_URL', 'http://localhost:1153');
    const room = { getStatus: () => 'connecting', subscribe: vi.fn(), connect: vi.fn() };
    mocks.createClient.mockReturnValue({ enterRoom: () => ({ room, leave: vi.fn() }) });
    mocks.getYjsProviderForRoom.mockReturnValue({
      getYDoc: () => new Y.Doc(),
      awareness: { getStates: () => new Map(), on: vi.fn(), setLocalStateField: vi.fn() },
    });

    const { getRoomProvider } = await import('./yjsProvider');
    await getRoomProvider(roomIdSchema.parse('split-dev'));

    expect(mocks.createClient).toHaveBeenCalledWith({
      publicApiKey: 'pk_localdev',
      baseUrl: 'http://localhost:1153',
    });
  });

  it("shows a peer's color, and a peer with no usable name or color as a guest", async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', '');
    const states = new Map<number, unknown>([
      [1, { user: { name: 'Colored', color: '#123456' } }],
      [2, { user: { name: 'Blank color', color: '' } }],
      [3, { user: {} }],
      [4, { user: 'not a user' }],
    ]);
    mocks.WebrtcProvider.mockImplementation(function () {
      return {
        awareness: { getStates: () => states, on: vi.fn(), setLocalStateField: vi.fn() },
        on: vi.fn(),
      };
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(roomIdSchema.parse('split-pr'));

    expect(provider.store.getSnapshot().peers).toEqual([
      { id: '1', name: 'Colored', color: '#123456' },
      { id: '2', name: 'Blank color' },
      { id: '3', name: 'Guest' },
      { id: '4', name: 'Guest' },
    ]);
    provider.doc.destroy();
  });

  it('shares the identity over WebRTC, its color picked round the palette', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', '');
    const awareness = { getStates: () => new Map(), on: vi.fn(), setLocalStateField: vi.fn() };
    mocks.WebrtcProvider.mockImplementation(function () {
      return { awareness, on: vi.fn() };
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(roomIdSchema.parse('split-id'));
    provider.setIdentity({
      id: participantIdSchema.parse('p-eighth'),
      name: 'Eighth',
      colorIdx: 8,
    });

    expect(awareness.setLocalStateField).toHaveBeenCalledWith('user', {
      id: 'p-eighth',
      name: 'Eighth',
      colorIdx: 8,
      color: '#059669',
    });
    provider.doc.destroy();
  });

  it('sets up the room again after a failed setup', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY', '');
    mocks.IndexeddbPersistence.mockImplementationOnce(function () {
      return { whenSynced: Promise.reject(new Error('IndexedDB is unavailable')) };
    });
    mocks.WebrtcProvider.mockImplementation(function () {
      return {
        awareness: { getStates: () => new Map(), on: vi.fn(), setLocalStateField: vi.fn() },
        on: vi.fn(),
      };
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const roomId = roomIdSchema.parse('split-re');
    await expect(getRoomProvider(roomId)).rejects.toThrow('IndexedDB is unavailable');
    const provider = await getRoomProvider(roomId);

    expect(provider.store.getSnapshot().connection).toEqual({
      provider: 'WebRTC',
      status: 'connecting',
    });
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledTimes(2);
    provider.doc.destroy();
  });
});

describe('room names derived from the room id', () => {
  // These names hold each room's local data and its peers, so they must never change.
  it.each([
    [
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
      'splitsmart-p2p-urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
      'splitsmart-p2p-room-urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    ],
    ['split-k3x9', 'splitsmart-p2p-split-k3x9', 'splitsmart-p2p-room-split-k3x9'],
  ])('keeps the IndexedDB and WebRTC names for %s', (id, database, webrtcRoom) => {
    const roomId = roomIdSchema.parse(id);
    expect(indexedDbName(roomId)).toBe(database);
    expect(webrtcRoomName(roomId)).toBe(webrtcRoom);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { receiptSeedSchema } from '../domain/receipt/receiptSeed';
import { participantIdSchema } from '../domain/receipt/roomSnapshot';
import { roomIdSchema } from '../domain/room/roomId';
import { indexedDbName } from './yjsProvider';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getYjsProviderForRoom: vi.fn(),
  IndexeddbPersistence: vi.fn(),
}));

vi.mock('@liveblocks/client', () => ({ createClient: mocks.createClient }));
vi.mock('@liveblocks/yjs', () => ({ getYjsProviderForRoom: mocks.getYjsProviderForRoom }));
vi.mock('y-indexeddb', () => ({ IndexeddbPersistence: mocks.IndexeddbPersistence }));

type ProviderRegistry = typeof globalThis & {
  // oxlint-disable-next-line readonly/types -- each test deletes the global cache, so the module under test starts without one.
  __splitRoomProviders?: ReadonlyMap<string, Promise<unknown>>;
  // oxlint-disable-next-line readonly/types -- each test deletes the global client, as for the cache above.
  __splitLiveblocksClient?: unknown;
};

const registry = globalThis as ProviderRegistry;

/** What the room's provider reads of an awareness. */
type FakeAwareness = {
  readonly getStates: () => ReadonlyMap<number, unknown>;
  readonly on: (event: string, listener: () => void) => void;
  readonly setLocalStateField: (field: string, value: unknown) => void;
};

/** An awareness whose peers share `states`. */
function fakeAwareness(states: ReadonlyMap<number, unknown> = new Map()) {
  return { getStates: () => states, on: vi.fn(), setLocalStateField: vi.fn() };
}

/**
 * Liveblocks' client and Yjs provider, mocked: every room it enters has `status` and the document
 * `doc`, and its peers share their states through `awareness`.
 */
function mockLiveblocks(
  doc: Y.Doc = new Y.Doc(),
  awareness: FakeAwareness = fakeAwareness(),
  status = 'connecting',
) {
  const room = { getStatus: () => status, subscribe: vi.fn(), connect: vi.fn() };
  mocks.createClient.mockReturnValue({ enterRoom: () => ({ room, leave: vi.fn() }) });
  mocks.getYjsProviderForRoom.mockReturnValue({ getYDoc: () => doc, awareness });
  return room;
}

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

  it("syncs through Liveblocks, with tokens from the app's token route", async () => {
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
      total: 1,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [],
      items: [{ id: 'seed-item', name: 'Seed item', en: 'Seed item', eur: 1 }],
    });
    const providerPromise = getRoomProvider(roomIdSchema.parse('split-lb'), seed);
    expect(getRoomProvider(roomIdSchema.parse('split-lb'))).toBe(providerPromise);

    expect(mocks.createClient).toHaveBeenCalledWith({
      authEndpoint: expect.any(Function) as unknown,
    });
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
    expect(provider.store.getSnapshot().connection).toEqual({ status: 'connected' });
    expect(provider.store.getSnapshot().title).toBe('Restored locally');
    expect(provider.store.getSnapshot().items.map((item) => item.id)).toEqual(['seed-item']);
    expect(provider.store.getSnapshot().peers).toEqual([
      { id: '1', name: 'Peer' },
      { id: '2', name: 'Duplicate identity' },
      { id: '3', name: 'Missing id' },
    ]);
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

  it('keeps a new room empty until Liveblocks syncs it, when it has no seed', async () => {
    const doc = new Y.Doc();
    mockLiveblocks(doc, fakeAwareness(new Map([[1, { user: { name: 'Same person' } }]])));

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(roomIdSchema.parse('split-new'));

    expect(provider.doc).toBe(doc);
    expect(provider.doc).toBe(mocks.IndexeddbPersistence.mock.calls[0]?.[1]);
    expect(provider.store.getSnapshot().items).toEqual([]);
    expect(provider.store.getSnapshot().participants).toEqual([]);
    expect(provider.store.getSnapshot().connection).toEqual({ status: 'connecting' });
    expect(provider.store.getSnapshot().peers).toEqual([{ id: '1', name: 'Same person' }]);
    doc.destroy();
  });

  it('does not apply a legacy seed to a room that already has items', async () => {
    mockLiveblocks();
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

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(
      roomIdSchema.parse('split-data'),
      receiptSeedSchema.parse({
        title: 'Link title',
        total: 1,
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

  it.each([
    ['initial', 'connecting'],
    ['connecting', 'connecting'],
    ['connected', 'connected'],
    ['reconnecting', 'reconnecting'],
    ['disconnected', 'disconnected'],
  ] as const)('shows a Liveblocks room that is %s as %s', async (status, shown) => {
    const doc = new Y.Doc();
    mockLiveblocks(doc, fakeAwareness(), status);

    const { getRoomProvider } = await import('./yjsProvider');
    const provider = await getRoomProvider(roomIdSchema.parse('split-st'));

    expect(provider.store.getSnapshot().connection).toEqual({ status: shown });
    doc.destroy();
  });

  it('connects Liveblocks through the configured server, such as the local dev server', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIVEBLOCKS_BASE_URL', 'http://localhost:1153');
    mockLiveblocks();

    const { getRoomProvider } = await import('./yjsProvider');
    await getRoomProvider(roomIdSchema.parse('split-dev'));

    expect(mocks.createClient).toHaveBeenCalledWith({
      authEndpoint: expect.any(Function) as unknown,
      baseUrl: 'http://localhost:1153',
    });
  });

  it("shows a peer's color, and a peer with no usable name or color as a guest", async () => {
    const states = new Map<number, unknown>([
      [1, { user: { name: 'Colored', color: '#123456' } }],
      [2, { user: { name: 'Blank color', color: '' } }],
      [3, { user: {} }],
      [4, { user: 'not a user' }],
    ]);
    mockLiveblocks(new Y.Doc(), fakeAwareness(states));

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

  it('shares the identity with peers, its color picked round the palette', async () => {
    const awareness = fakeAwareness();
    mockLiveblocks(new Y.Doc(), awareness);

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
    mockLiveblocks();
    mocks.IndexeddbPersistence.mockImplementationOnce(function () {
      return { whenSynced: Promise.reject(new Error('IndexedDB is unavailable')) };
    });

    const { getRoomProvider } = await import('./yjsProvider');
    const roomId = roomIdSchema.parse('split-re');
    await expect(getRoomProvider(roomId)).rejects.toThrow('IndexedDB is unavailable');
    const provider = await getRoomProvider(roomId);

    expect(provider.store.getSnapshot().connection).toEqual({ status: 'connecting' });
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledTimes(2);
    provider.doc.destroy();
  });
});

describe('room names derived from the room id', () => {
  // This name holds each room's local data, so it must never change.
  it.each([
    [
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
      'splitsmart-p2p-urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    ],
    ['split-k3x9', 'splitsmart-p2p-split-k3x9'],
  ])('keeps the IndexedDB name for %s', (id, database) => {
    expect(indexedDbName(roomIdSchema.parse(id))).toBe(database);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { amountSchema } from '../domain/money/amount';
import { defaultCurrencyCode } from '../domain/money/currency';
import { participantIdSchema } from '../domain/receipt/roomSnapshot';
import { roomIdSchema } from '../domain/room/roomId';
import { itemIdsInTurn } from './receiptStore.testing';
import { type OpenRoomDeps, openRoom, indexedDbName } from './yjsProvider';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getYjsProviderForRoom: vi.fn(),
  IndexeddbPersistence: vi.fn(),
}));

vi.mock('@liveblocks/client', () => ({ createClient: mocks.createClient }));
vi.mock('@liveblocks/yjs', () => ({ getYjsProviderForRoom: mocks.getYjsProviderForRoom }));
vi.mock('y-indexeddb', () => ({ IndexeddbPersistence: mocks.IndexeddbPersistence }));

/**
 * Deps with an empty cache of their own, so each test starts with no provider or client. Their
 * auth callback is never called, since Liveblocks' client is mocked.
 */
function roomDeps() {
  return {
    cache: {},
    auth: vi.fn<OpenRoomDeps['auth']>(),
    newItemId: itemIdsInTurn(),
  } satisfies OpenRoomDeps;
}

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
  const room = {
    getStatus: () => status,
    subscribe: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  mocks.createClient.mockReturnValue({ enterRoom: () => ({ room, leave: vi.fn() }) });
  mocks.getYjsProviderForRoom.mockReturnValue({ getYDoc: () => doc, awareness });
  return room;
}

describe('room sync provider selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.IndexeddbPersistence.mockImplementation(function () {
      return { whenSynced: Promise.resolve() };
    });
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
    const listeners = new Map<string, (value: string) => void>();
    function onRoomStatus(status: string) {
      listeners.get('status')?.(status);
    }
    const room = {
      getStatus: () => 'connecting' as const,
      subscribe: vi.fn((event: string, listener: (value: string) => void) => {
        listeners.set(event, listener);
        return vi.fn();
      }),
      connect: vi.fn(() => {
        expect(doc.getMap('meta').get('title')).toBe('Restored locally');
        onRoomStatus('connected');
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

    const deps = roomDeps();
    const opening = openRoom(roomIdSchema.parse('split-lb'), null, deps);

    expect(mocks.createClient).toHaveBeenCalledExactlyOnceWith({ authEndpoint: deps.auth });
    expect(client.enterRoom).toHaveBeenCalledWith('split-lb', {
      autoConnect: false,
      initialPresence: { user: null },
    });
    expect(mocks.getYjsProviderForRoom).toHaveBeenCalledWith(room);
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledWith('splitsmart-p2p-split-lb', doc);
    expect(room.connect).not.toHaveBeenCalled();

    completePersistence();
    const { provider } = await opening;

    expect(provider.doc).toBe(doc);
    expect(room.connect).toHaveBeenCalledOnce();
    expect(room.subscribe).toHaveBeenCalledWith('status', expect.any(Function));
    expect(room.subscribe).toHaveBeenCalledWith('lost-connection', expect.any(Function));
    expect(provider.store.getSnapshot().title).toBe('Restored locally');
    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'online',
      here: [
        { id: '1', name: 'Peer' },
        { id: '2', name: 'Duplicate identity' },
        { id: '3', name: 'Missing id' },
      ],
    });
    states.set(4, { user: { id: 'peer-2', name: 'Another peer' } });
    onAwarenessChange?.();
    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'online',
      here: [
        { id: '1', name: 'Peer' },
        { id: '2', name: 'Duplicate identity' },
        { id: '3', name: 'Missing id' },
        { id: '4', name: 'Another peer' },
      ],
    });
    states.delete(1);
    states.delete(2);
    states.delete(3);
    states.delete(4);
    onAwarenessChange?.();
    expect(provider.store.getSnapshot().whoIsHere).toEqual({ status: 'online', here: [] });

    onRoomStatus('disconnected');
    expect(provider.store.getSnapshot().whoIsHere).toEqual({ status: 'offline', wereHere: [] });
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

  it('keeps a new room empty until Liveblocks syncs it', async () => {
    const doc = new Y.Doc();
    mockLiveblocks(doc, fakeAwareness(new Map([[1, { user: { name: 'Same person' } }]])));

    const deps = roomDeps();
    const { provider } = await openRoom(roomIdSchema.parse('split-new'), null, deps);

    expect(provider.doc).toBe(doc);
    expect(provider.doc).toBe(mocks.IndexeddbPersistence.mock.calls[0]?.[1]);
    expect(provider.store.getSnapshot().items).toEqual([]);
    expect(provider.store.getSnapshot().participants).toEqual([]);
    expect(provider.store.getSnapshot().whoIsHere).toEqual({ status: 'opening' });
    doc.destroy();
  });

  it.each([
    ['initial', { status: 'opening' }],
    ['connecting', { status: 'opening' }],
    ['connected', { status: 'online', here: [] }],
    ['reconnecting', { status: 'reconnecting', here: [] }],
    ['disconnected', { status: 'offline', wereHere: [] }],
  ] as const)('shows a Liveblocks room that is %s as %j', async (status, shown) => {
    const doc = new Y.Doc();
    mockLiveblocks(doc, fakeAwareness(), status);

    const deps = roomDeps();
    const { provider } = await openRoom(roomIdSchema.parse('split-st'), null, deps);

    expect(provider.store.getSnapshot().whoIsHere).toEqual(shown);
    doc.destroy();
  });

  it('leaves this phone out of who is here', async () => {
    const doc = new Y.Doc();
    const states = new Map<number, unknown>([
      [doc.clientID, { user: { name: 'Me' } }],
      [1, { user: { name: 'Bea' } }],
    ]);
    mockLiveblocks(doc, fakeAwareness(states), 'connected');

    const { provider } = await openRoom(roomIdSchema.parse('split-me'), null, roomDeps());

    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'online',
      here: [{ id: '1', name: 'Bea' }],
    });
    doc.destroy();
  });

  it('freezes who was here once the connection is lost, though Liveblocks forgets them silently, and catches up once it is restored', async () => {
    const doc = new Y.Doc();
    const states = new Map<number, unknown>([
      [1, { user: { name: 'Bea' } }],
      [2, { user: { name: 'Carlo' } }],
    ]);
    const room = mockLiveblocks(doc, fakeAwareness(states), 'connected');
    const listeners = new Map<string, (value: string) => void>();
    room.subscribe.mockImplementation((event: string, listener: (value: string) => void) => {
      listeners.set(event, listener);
    });
    const { provider } = await openRoom(roomIdSchema.parse('split-lost'), null, roomDeps());
    const bea = { id: '1', name: 'Bea' };
    const carlo = { id: '2', name: 'Carlo' };

    listeners.get('status')?.('reconnecting');
    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'reconnecting',
      here: [bea, carlo],
    });
    // Liveblocks forgets the others as it reports the loss, and the awareness says nothing.
    states.clear();
    listeners.get('lost-connection')?.('lost');
    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'offline',
      wereHere: [bea, carlo],
    });

    states.set(2, { user: { name: 'Carlo' } });
    states.set(3, { user: { name: 'Dana' } });
    listeners.get('status')?.('connected');
    listeners.get('lost-connection')?.('restored');
    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'online',
      here: [carlo, { id: '3', name: 'Dana' }],
    });
    doc.destroy();
  });

  it("shows the room full once Liveblocks turns the phone away as full, and not for the room's other errors", async () => {
    const doc = new Y.Doc();
    const room = mockLiveblocks(doc, fakeAwareness(), 'connecting');
    const listeners = new Map<string, (value: unknown) => void>();
    room.subscribe.mockImplementation((event: string, listener: (value: unknown) => void) => {
      listeners.set(event, listener);
    });
    const { provider } = await openRoom(roomIdSchema.parse('split-full'), null, roomDeps());

    // Another kind of error, even with a full room's code, says nothing about the connection.
    listeners.get('error')?.({ context: { type: 'AI_CONNECTION_ERROR', code: 4005 } });
    expect(provider.store.getSnapshot().whoIsHere).toEqual({ status: 'opening' });

    // As Liveblocks 3.25.1 sends it: the error first, then the status it gives up in.
    listeners.get('error')?.({
      context: { type: 'ROOM_CONNECTION_ERROR', code: 4005, roomId: 'split-full' },
    });
    listeners.get('status')?.('disconnected');
    expect(provider.store.getSnapshot().whoIsHere).toEqual({ status: 'full' });
    doc.destroy();
  });

  it('connects Liveblocks through the configured server, such as the local dev server', async () => {
    mockLiveblocks();

    const deps = roomDeps();
    await openRoom(roomIdSchema.parse('split-dev'), 'http://localhost:1153', deps);

    expect(mocks.createClient).toHaveBeenCalledExactlyOnceWith({
      authEndpoint: deps.auth,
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
    mockLiveblocks(new Y.Doc(), fakeAwareness(states), 'connected');

    const deps = roomDeps();
    const { provider } = await openRoom(roomIdSchema.parse('split-pr'), null, deps);

    expect(provider.store.getSnapshot().whoIsHere).toEqual({
      status: 'online',
      here: [
        { id: '1', name: 'Colored', color: '#123456' },
        { id: '2', name: 'Blank color' },
        { id: '3', name: 'Guest' },
        { id: '4', name: 'Guest' },
      ],
    });
    provider.doc.destroy();
  });

  it('shares the identity with peers, its color picked round the palette', async () => {
    const awareness = fakeAwareness();
    mockLiveblocks(new Y.Doc(), awareness);

    const deps = roomDeps();
    const { provider } = await openRoom(roomIdSchema.parse('split-id'), null, deps);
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

  it('shares one Liveblocks client through the cache it is given, and enters the room on each open', async () => {
    mockLiveblocks();
    const deps = roomDeps();

    const opens = [
      openRoom(roomIdSchema.parse('split-a'), null, deps),
      openRoom(roomIdSchema.parse('split-b'), null, deps),
      openRoom(roomIdSchema.parse('split-a'), null, deps),
      openRoom(roomIdSchema.parse('split-a'), null, roomDeps()),
    ];

    expect(mocks.createClient).toHaveBeenCalledTimes(2);
    const client: unknown = mocks.createClient.mock.results[0]?.value;
    expect(deps.cache).toStrictEqual({ __splitLiveblocksClient: client });
    expect(mocks.IndexeddbPersistence.mock.calls.map(([name]: readonly unknown[]) => name)).toEqual(
      [
        'splitsmart-p2p-split-a',
        'splitsmart-p2p-split-b',
        'splitsmart-p2p-split-a',
        'splitsmart-p2p-split-a',
      ],
    );
    await Promise.all(opens);
  });

  it('closes the connection and opens it again, keeping the document, and leaves the room it entered', async () => {
    const doc = new Y.Doc();
    const room = mockLiveblocks(doc);
    const leave = vi.fn();
    mocks.createClient.mockReturnValue({ enterRoom: () => ({ room, leave }) });
    const open = await openRoom(roomIdSchema.parse('split-go'), null, roomDeps());
    expect(room.connect).toHaveBeenCalledOnce();

    open.disconnect();
    expect(room.disconnect).toHaveBeenCalledOnce();
    expect(leave).not.toHaveBeenCalled();

    open.reconnect();
    expect(room.connect).toHaveBeenCalledTimes(2);
    expect(open.provider.doc).toBe(doc);

    open.leave();
    expect(leave).toHaveBeenCalledOnce();
    expect(room.disconnect).toHaveBeenCalledOnce();
    doc.destroy();
  });

  it("gives the room's store the new item ids it's given", async () => {
    mockLiveblocks();
    const deps = roomDeps();
    const { provider } = await openRoom(roomIdSchema.parse('split-it'), null, deps);

    provider.store.addItem('Soup', '', amountSchema(defaultCurrencyCode).decode(4));

    expect(provider.store.getSnapshot().items.map(({ id }) => id)).toStrictEqual(['new-item-1']);
    provider.doc.destroy();
  });

  it('leaves the room it entered when its setup fails, without connecting, and sets it up again on the next open', async () => {
    const room = mockLiveblocks();
    const leave = vi.fn();
    mocks.createClient.mockReturnValue({ enterRoom: () => ({ room, leave }) });
    mocks.IndexeddbPersistence.mockImplementationOnce(function () {
      return { whenSynced: Promise.reject(new Error('IndexedDB is unavailable')) };
    });

    const deps = roomDeps();
    const roomId = roomIdSchema.parse('split-re');
    await expect(openRoom(roomId, null, deps)).rejects.toThrow('IndexedDB is unavailable');
    expect(leave).toHaveBeenCalledOnce();
    expect(room.connect).not.toHaveBeenCalled();
    const { provider } = await openRoom(roomId, null, deps);

    expect(provider.store.getSnapshot().whoIsHere).toEqual({ status: 'opening' });
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledTimes(2);
    expect(leave).toHaveBeenCalledOnce();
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

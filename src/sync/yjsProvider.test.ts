import { ConvexError } from 'convex/values';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { amountSchema } from '@/domain/money/amount';
import { defaultCurrencyCode } from '@/domain/money/currency';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { type RoomId, roomIdSchema } from '@/domain/room/roomId';
import { BROWSER_HAS_TOO_MANY_PHONES, ROOM_IS_FULL } from '@/domain/room/roomList';
import { createRetainedCache } from '@/utils/retainedCache';
import { settled } from '@/utils/retainedCache.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import type { ConvexRoom, Here, RoomVersion } from './convexRoomServer';
import { fakePage } from './phoneSignals.testing';
import { ReceiptStore } from './receiptStore';
import { idsInTurn, storeOver } from './receiptStore.testing';
import { LOST_AFTER_MS } from './whoIsHere';
import { type OpenRoomConfig, type OpenRoomDeps, indexedDbName, openRoom } from './yjsProvider';

const mocks = vi.hoisted(() => ({ IndexeddbPersistence: vi.fn() }));

vi.mock('y-indexeddb', () => ({ IndexeddbPersistence: mocks.IndexeddbPersistence }));

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000006');
const roomConfig: OpenRoomConfig = { restoreWithinMs: 30_000 };

/**
 * A y-indexeddb persistence as the real one behaves: `_db` settles as the database opens or fails
 * to, and `whenSynced` only ever resolves, once the document is restored.
 */
function persistence(opened: Promise<unknown> = Promise.resolve({})) {
  let destroys = 0;
  return {
    _db: opened,
    whenSynced: opened.then(
      () => undefined,
      () => new Promise(() => {}),
    ),
    // As y-indexeddb's: it closes the database once it opens, so it rejects as opening does. Not a
    // `vi.fn`, which would handle the rejection it returns.
    destroy() {
      destroys += 1;
      return opened.then(() => undefined);
    },
    destroys: () => destroys,
  };
}

/**
 * Has y-indexeddb restore each room's document as `restore` does, which by default finds nothing
 * saved. Gives each document it was asked to restore, in turn.
 */
function indexedDb(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which a restore writes to.
  restore: (
    doc: Y.Doc,
  ) => Pick<ReturnType<typeof persistence>, '_db' | 'whenSynced' | 'destroy'> = () => persistence(),
): readonly Y.Doc[] {
  const docs: Y.Doc[] = [];
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- as above.
  mocks.IndexeddbPersistence.mockImplementation(function (_name: string, doc: Y.Doc) {
    docs.push(doc);
    return restore(doc);
  });
  return docs;
}

/** A row of the server's list for another phone: `person`'s, or nobody's yet with null. */
function row(person: string | null): Here {
  return { phone: null, person, mine: false, away: false };
}

/** The row of the server's list for the phone the room's first connection lists. */
const mine: Here = { phone: 'phone-1', person: null, mine: true, away: false };

/**
 * The server, and each connection a room opens to it. Its copy of the room is a real Yjs document,
 * which every connection reads and writes. A connection starts down. Its phone hears nothing of
 * the server's version, its list or the connection itself until the test says so.
 */
function fakeConvex() {
  const copy = new Y.Doc();
  let rev = 0;
  copy.on('update', () => {
    rev += 1;
  });
  let gate: Promise<void> = Promise.resolve();
  let failure: Error | null = null;
  let refusal: unknown = null;

  /** A request to read or write the copy, answered once nothing holds it, unless the server fails. */
  async function answer<Answer>(give: () => Answer): Promise<Answer> {
    await gate;
    if (failure !== null) throw failure;
    return give();
  }

  function connection() {
    let connected = false;
    let closeFailure: Error | null = null;
    /** What the phone said or did to the connection, apart from syncing, in turn. */
    const did: string[] = [];
    /** Each watch of the version, and what to tell when it fails. */
    const onVersions = new Map<(version: RoomVersion) => void, (error: unknown) => void>();
    /** Each watch of the list, the id it's watched as, and what to tell when it fails. */
    const onHeres = new Map<
      (here: readonly Here[]) => void,
      { readonly phone: string; readonly onError: (error: unknown) => void }
    >();
    const onConnections = new Set<(connected: boolean) => void>();
    /** How many times the phone asked the server to take an update. */
    let takes = 0;

    const room: ConvexRoom = {
      watchVersion(onVersion, onError) {
        onVersions.set(onVersion, onError);
        return () => onVersions.delete(onVersion);
      },
      missing: (vector) => answer(() => Y.encodeStateAsUpdate(copy, vector.slice())),
      take: (update) => {
        takes += 1;
        return answer(() => Y.applyUpdate(copy, update.slice()));
      },
      watchHere(phone, onHere, onError) {
        onHeres.set(onHere, { phone, onError });
        return () => onHeres.delete(onHere);
      },
      sayHere: async (phone, person) => {
        did.push(`here ${phone} ${String(person)}`);
        await Promise.resolve();
        // oxlint-disable-next-line typescript/only-throw-error -- whatever the test has the server refuse with, as Convex's client rejects.
        if (refusal !== null) throw refusal;
      },
      sayAway: async (phone) => {
        did.push(`away ${phone}`);
        return Promise.resolve();
      },
      leave: async (phone) => {
        did.push(`leave ${phone}`);
        return Promise.resolve();
      },
      isConnected: () => connected,
      onConnection(listener) {
        onConnections.add(listener);
        return () => onConnections.delete(listener);
      },
      isConnecting: () => false,
      hurry: () => void did.push('hurry'),
      drop: () => void did.push('drop'),
      close: () => {
        did.push('close');
        return closeFailure === null ? Promise.resolve() : Promise.reject(closeFailure);
      },
    };

    return {
      room,
      did,
      takes: () => takes,
      /** The connection comes up. */
      up() {
        connected = true;
        for (const listener of onConnections) listener(true);
      },
      /** The connection goes down. */
      down() {
        connected = false;
        for (const listener of onConnections) listener(false);
      },
      /** The phone hears the server's version of its copy, as it is now. */
      saysVersion() {
        for (const onVersion of onVersions.keys()) {
          onVersion({ rev, vector: Y.encodeStateVector(copy) });
        }
      },
      /** The phone hears the server's list of the phones in the room. */
      lists(here: readonly Here[]) {
        for (const onHere of onHeres.keys()) onHere(here);
      },
      /** Each id the phone watches the list as. */
      listedAs: () => [...onHeres.values()].map(({ phone }) => phone),
      /** Fails the phone's watch of the server's version with `error`. */
      failWatchingVersion(error: Error) {
        for (const onError of onVersions.values()) onError(error);
      },
      /** Fails the phone's watch of the server's list with `error`. */
      failWatchingList(error: Error) {
        for (const { onError } of onHeres.values()) onError(error);
      },
      /** How many things the phone still watches: the version, the list and the connection. */
      watching: () => onVersions.size + onHeres.size + onConnections.size,
      /** Has closing the connection fail with `error`. */
      failClosing(error: Error) {
        closeFailure = error;
      },
    };
  }

  const connections: ReturnType<typeof connection>[] = [];
  return {
    copy,
    connect: vi.fn<OpenRoomDeps['connect']>(() => {
      const opened = connection();
      connections.push(opened);
      return opened.room;
    }),
    /** The connection the room opened `nth`, counted from 1, or the latest it opened. */
    connection(nth = connections.length) {
      const opened = connections[nth - 1];
      if (opened === undefined) throw new Error(`The room opened no connection ${String(nth)}.`);
      return opened;
    },
    /** Leaves every read or write of the copy unanswered until the function it returns is called. */
    hold() {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      gate = promise.then(() => undefined);
      return () => resolve(undefined);
    },
    /** Refuses every read or write of the copy with `error` from now on. */
    fails(error: Error) {
      failure = error;
    },
    /** Refuses each phone that says it's here with `error` from now on, or none with null. */
    refuses(error: unknown) {
      refusal = error;
    },
  };
}

/** What a room is opened with: a fake server, page and clock, and phone ids made in turn. */
function setup() {
  const convex = fakeConvex();
  const scheduler = fakeScheduler();
  const page = fakePage();
  const onError = vi.fn<(error: unknown) => void>();
  let phones = 0;
  const deps = {
    scheduler,
    connect: convex.connect,
    page: page.page,
    newPhoneId: () => `phone-${String(++phones)}`,
    onError,
    ...idsInTurn(),
  } satisfies OpenRoomDeps;
  return { convex, scheduler, page, onError, deps, open: () => openRoom(roomId, roomConfig, deps) };
}

/** The room, opened with nothing saved on the phone, and its first connection, which is down. */
async function opened() {
  const made = setup();
  const room = await made.open();
  const { store } = room.provider;
  return { ...made, room, store, link: made.convex.connection() };
}

/** The person `store`'s receipt names `name`, added to it. */
function named(store: Pick<ReceiptStore, 'addParticipant'>, name: string): Participant {
  const participant = store.addParticipant(name);
  if (participant === null) throw new Error(`The receipt took nobody named "${name}".`);
  return participant;
}

beforeEach(() => {
  vi.clearAllMocks();
  indexedDb();
});

describe('opening a room', () => {
  it('restores the room from its IndexedDB database before it connects to the server', async () => {
    const { promise: restored, resolve: restore } = Promise.withResolvers<undefined>();
    const docs = indexedDb(() => ({ ...persistence(), whenSynced: restored }));
    const { convex, open } = setup();

    const opening = open();
    await settled();
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledExactlyOnceWith(
      'splitsmart-p2p-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000006',
      docs[0],
    );
    expect(convex.connect).not.toHaveBeenCalled();

    restore(undefined);
    const { provider } = await opening;
    expect(convex.connect).toHaveBeenCalledExactlyOnceWith(roomId);
    expect(provider.doc).toBe(docs[0]);
    provider.doc.destroy();
  });

  it('opens each room afresh, with a document and a connection of its own', async () => {
    const { convex, open } = setup();

    const first = await open();
    const second = await open();

    expect(second.provider.doc).not.toBe(first.provider.doc);
    expect(convex.connect).toHaveBeenCalledTimes(2);
    expect(convex.connection(1).listedAs()).toStrictEqual(['phone-1']);
    expect(convex.connection(2).listedAs()).toStrictEqual(['phone-2']);
    first.leave();
    second.leave();
  });

  it("rejects, connecting nothing, when IndexedDB can't be opened, and opens the room the next time", async () => {
    // As lib0's openDB rejects: an Error made from the open request's error, such as a private
    // window's refusal.
    const refused = new Error(
      String(
        new DOMException(
          'The operation failed for reasons unrelated to the database itself.',
          'UnknownError',
        ),
      ),
    );
    const failed = persistence(Promise.reject(refused));
    const docs = indexedDb(() => failed);
    const { convex, open } = setup();

    const error: unknown = await open().catch((rejected: unknown) => rejected);

    expect(error).toBeInstanceOf(Error);
    expect(error).toHaveProperty(
      'message',
      'Could not open the room\'s IndexedDB database "splitsmart-p2p-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000006".',
    );
    expect(error).toHaveProperty('cause', refused);
    expect(failed.destroys()).toBe(1);
    expect(docs[0]?.isDestroyed).toBe(true);
    expect(convex.connect).not.toHaveBeenCalled();

    indexedDb();
    const { provider } = await open();
    expect(provider.store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    expect(convex.connect).toHaveBeenCalledOnce();
    provider.doc.destroy();
  });

  it.each([
    ['opening its database', () => persistence(new Promise(() => {}))],
    ['reading the document back', () => ({ ...persistence(), whenSynced: new Promise(() => {}) })],
  ])(
    "rejects, connecting nothing, when IndexedDB hangs %s past the time it's given",
    async (_case, hanging) => {
      const hung = hanging();
      const docs = indexedDb(() => hung);
      const { convex, scheduler, open } = setup();

      const outcome = open().then(
        () => 'opened',
        (error: unknown) => error,
      );
      await settled();
      scheduler.advance(roomConfig.restoreWithinMs - 1);
      await settled();
      expect(docs[0]?.isDestroyed).toBe(false);
      scheduler.advance(1);

      const error = await outcome;
      expect(error).toBeInstanceOf(Error);
      expect(error).toHaveProperty(
        'message',
        'The room\'s IndexedDB database "splitsmart-p2p-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000006" didn\'t restore within "30000" ms.',
      );
      expect(hung.destroys()).toBe(1);
      expect(docs[0]?.isDestroyed).toBe(true);
      expect(convex.connect).not.toHaveBeenCalled();
    },
  );

  it('refuses a restore time no timer keeps, before it opens anything', async () => {
    const { convex, deps } = setup();

    await expect(openRoom(roomId, { restoreWithinMs: 1.5 }, deps)).rejects.toThrow(
      new RangeError(
        'A timer\'s delay must be a whole number of milliseconds from 0 to 2147483647, not "1.5".',
      ),
    );
    expect(mocks.IndexeddbPersistence).not.toHaveBeenCalled();
    expect(convex.connect).not.toHaveBeenCalled();
  });

  it('stops timing the restore once the room is restored', async () => {
    const { convex, scheduler, deps } = setup();
    const timing: number[] = [];

    const { provider } = await openRoom(roomId, roomConfig, {
      ...deps,
      connect: (id) => {
        timing.push(scheduler.pending());
        return convex.connect(id);
      },
    });

    expect(timing).toStrictEqual([0]);
    provider.doc.destroy();
  });

  it("destroys the document and rejects when the connection can't be opened", async () => {
    const docs = indexedDb();
    const { deps } = setup();
    const failed = new Error('No connection could be opened.');

    await expect(
      openRoom(roomId, roomConfig, {
        ...deps,
        connect: () => {
          throw failed;
        },
      }),
    ).rejects.toBe(failed);
    expect(docs[0]?.isDestroyed).toBe(true);
  });
});

describe('which copy of the receipt the phone holds', () => {
  it("has no copy of a room this phone never held until the server first answers, then the room's", async () => {
    const { convex, store, link, room } = await opened();
    convex.copy.getMap('meta').set('title', 'Dinner');
    expect(store.getSnapshot().copy).toBe('none');

    link.saysVersion();
    await settled();

    expect(store.getSnapshot()).toMatchObject({ copy: 'current', title: 'Dinner' });
    room.leave();
  });

  it('has the copy this phone saved, as IndexedDB restored it, until the server first answers', async () => {
    indexedDb((doc) => {
      doc.getMap('meta').set('title', 'Saved on this phone');
      return persistence();
    });
    const { convex, store, link, room } = await opened();
    expect(store.getSnapshot()).toMatchObject({ copy: 'saved', title: 'Saved on this phone' });

    link.saysVersion();
    await settled();

    expect(store.getSnapshot().copy).toBe('current');
    // A saved copy may hold edits the server never got, so the phone sends what the server lacks.
    expect(convex.copy.getMap('meta').get('title')).toBe('Saved on this phone');
    room.leave();
  });

  it('has no copy still while the server refuses to answer, and tells of each refusal', async () => {
    const { convex, store, link, onError, room } = await opened();
    const refused = new Error('The server refused.');
    convex.fails(refused);

    link.saysVersion();
    await settled();

    expect(store.getSnapshot().copy).toBe('none');
    expect(onError.mock.calls).toStrictEqual([[refused]]);
    room.leave();
  });

  it("keeps the room's copy once it has it, with the connection closed or opened again", async () => {
    const { store, link, room } = await opened();
    link.saysVersion();
    await settled();

    room.disconnect();
    expect(store.getSnapshot().copy).toBe('current');
    room.reconnect();
    expect(store.getSnapshot().copy).toBe('current');
    room.leave();
  });

  it("gets the room's copy over a later connection when the first closed before the server answered", async () => {
    const { convex, store, link, room } = await opened();
    const release = convex.hold();
    link.saysVersion();
    await settled();

    room.disconnect();
    release();
    await settled();
    expect(store.getSnapshot().copy).toBe('none');

    room.reconnect();
    convex.connection().saysVersion();
    await settled();
    expect(store.getSnapshot().copy).toBe('current');
    room.leave();
  });
});

describe("who's here", () => {
  it('is opening until the connection is up and the server lists this phone', async () => {
    const { store, link, room } = await opened();
    const bea = named(store, 'Bea');
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    link.up();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    // Until the phone's own row is there, the list may hold phones that left long ago.
    link.lists([row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    link.lists([mine, row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: bea.id, name: 'Bea', participantId: bea.id }],
    });
    room.leave();
  });

  it('is opening while the server lists this phone but the connection is not up yet', async () => {
    const { store, link, room } = await opened();

    link.lists([mine]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    link.up();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'online', here: [] });
    room.leave();
  });

  it('lists each other person once, however many phones they are on, by the name the receipt gives them or as a guest', async () => {
    const { store, link, room } = await opened();
    const bea = named(store, 'Bea');
    const carlo = named(store, 'Carlo');
    const stranger = personIdFor('someone the receipt does not name');
    link.up();

    link.lists([
      row(carlo.id),
      mine,
      // A phone nobody has joined on yet.
      row(null),
      row(bea.id),
      // Carlo's other phone.
      row(carlo.id),
      row(stranger),
      row('not a person id'),
    ]);

    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [
        { id: carlo.id, name: 'Carlo', participantId: carlo.id },
        { id: bea.id, name: 'Bea', participantId: bea.id },
        { id: stranger, name: 'Guest', participantId: stranger },
        { id: 'not a person id', name: 'Guest' },
      ],
    });
    room.leave();
  });

  it("leaves this phone's own row out, even once it has said who it is", async () => {
    const { store, link, room } = await opened();
    const bea = named(store, 'Bea');
    link.up();

    link.lists([{ ...mine, person: bea.id }]);

    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'online', here: [] });
    room.leave();
  });

  it('follows the list as people come and go while online', async () => {
    const { store, link, room } = await opened();
    const bea = named(store, 'Bea');
    const carlo = named(store, 'Carlo');
    link.up();
    link.lists([mine, row(bea.id)]);

    link.lists([mine, row(bea.id), row(carlo.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [
        { id: bea.id, name: 'Bea', participantId: bea.id },
        { id: carlo.id, name: 'Carlo', participantId: carlo.id },
      ],
    });

    link.lists([mine]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'online', here: [] });
    room.leave();
  });

  it('keeps who was here a moment ago when the connection drops, then goes offline with them after 5 s', async () => {
    const { store, link, scheduler, room } = await opened();
    const bea = named(store, 'Bea');
    const carlo = named(store, 'Carlo');
    const beaHere = { id: bea.id, name: 'Bea', participantId: bea.id };
    link.up();
    link.lists([mine, row(bea.id)]);

    link.down();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'reconnecting',
      here: [beaHere],
    });

    // What the list says while the connection is down isn't shown until it's back.
    link.lists([mine, row(carlo.id)]);
    scheduler.advance(LOST_AFTER_MS - 1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'reconnecting',
      here: [beaHere],
    });

    scheduler.advance(1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'offline', wereHere: [beaHere] });
    room.leave();
  });

  it('is online again, with the list as it reads by then, once the connection is back', async () => {
    const { store, link, scheduler, room } = await opened();
    const bea = named(store, 'Bea');
    const carlo = named(store, 'Carlo');
    link.up();
    link.lists([mine, row(bea.id)]);
    link.down();
    scheduler.advance(LOST_AFTER_MS);
    link.lists([mine, row(carlo.id)]);
    expect(store.getSnapshot().whoIsHere.status).toBe('offline');

    link.up();

    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: carlo.id, name: 'Carlo', participantId: carlo.id }],
    });
    room.leave();
  });

  it('never goes offline when the connection is back within 5 s', async () => {
    const { store, link, scheduler, room } = await opened();
    link.up();
    link.lists([mine]);

    link.down();
    scheduler.advance(LOST_AFTER_MS - 1);
    link.up();
    scheduler.advance(LOST_AFTER_MS);

    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'online', here: [] });
    room.leave();
  });

  it('counts the 5 s afresh each time the connection drops', async () => {
    const { store, link, scheduler, room } = await opened();
    link.up();
    link.lists([mine]);
    link.down();
    scheduler.advance(LOST_AFTER_MS - 1);
    link.up();

    link.down();
    scheduler.advance(LOST_AFTER_MS - 1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'reconnecting', here: [] });
    scheduler.advance(1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'offline', wereHere: [] });
    room.leave();
  });

  it('goes offline with nobody when the connection never comes up within 5 s, and online once it does', async () => {
    const { store, link, scheduler, room } = await opened();

    scheduler.advance(LOST_AFTER_MS - 1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    scheduler.advance(1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'offline', wereHere: [] });

    link.up();
    link.lists([mine]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'online', here: [] });
    room.leave();
  });

  it('is full once the server refuses to list the phone in a full room, until the server lists it', async () => {
    const made = setup();
    made.convex.refuses(new ConvexError(ROOM_IS_FULL));
    const room = await made.open();
    const { store } = room.provider;
    const link = made.convex.connection();
    const bea = named(store, 'Bea');
    link.up();
    link.lists([row(bea.id)]);
    await settled();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'full' });
    expect(made.onError).not.toHaveBeenCalled();

    // The list still changes while the phone is on none.
    link.lists([]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'full' });

    // The phone asks again by itself, and the server lists it once there's room.
    made.convex.refuses(null);
    made.scheduler.advance(10_000);
    await settled();
    expect(link.did).toStrictEqual(['here phone-1 null', 'here phone-1 null']);
    link.lists([mine, row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: bea.id, name: 'Bea', participantId: bea.id }],
    });
    room.leave();
  });

  it('is full, with nobody, when a full room turns away a phone it listed before', async () => {
    const { convex, store, link, scheduler, room } = await opened();
    const bea = named(store, 'Bea');
    link.up();
    link.lists([mine, row(bea.id)]);

    convex.refuses(new ConvexError(ROOM_IS_FULL));
    scheduler.advance(10_000);
    await settled();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'full' });

    // The list counts again only once it holds the phone.
    link.lists([row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'full' });
    room.leave();
  });

  it.each([
    ['an error that says nothing of the room', new Error('The server could not be told.')],
    ["another of the server's refusals", new ConvexError('not-this-room')],
  ])('tells of %s when the phone says it is here, and shows no full room', async (_case, error) => {
    const made = setup();
    made.convex.refuses(error);
    const room = await made.open();
    await settled();

    expect(made.onError.mock.calls).toStrictEqual([[error]]);
    expect(room.provider.store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    // Nor does it count a list that lacks the phone, which may hold phones long gone.
    const link = made.convex.connection();
    link.up();
    link.lists([row(named(room.provider.store, 'Bea').id)]);
    expect(room.provider.store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    room.leave();
  });

  it('says nothing of who is here when a refusal arrives after the connection is closed', async () => {
    const made = setup();
    const room = await made.open();
    const { store } = room.provider;
    const bea = named(store, 'Bea');
    const link = made.convex.connection();
    await settled();
    link.up();
    link.lists([row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    // The phone says who it is, the room closes its connection, and only then the server answers.
    made.convex.refuses(new ConvexError(BROWSER_HAS_TOO_MANY_PHONES));
    room.provider.setIdentity({ id: bea.id, name: 'Bea', colorIdx: 0 });
    room.disconnect();
    await settled();

    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    room.leave();
  });

  it('shows who is here to a phone the server keeps off its list for another reason', async () => {
    const made = setup();
    const refusal = new ConvexError(BROWSER_HAS_TOO_MANY_PHONES);
    made.convex.refuses(refusal);
    const room = await made.open();
    const { store } = room.provider;
    const bea = named(store, 'Bea');
    const link = made.convex.connection();
    await settled();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    link.up();
    link.lists([row(bea.id)]);

    expect(made.onError.mock.calls).toStrictEqual([[refusal]]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: bea.id, name: 'Bea', participantId: bea.id }],
    });
    room.leave();
  });

  it("tells of a failure to watch the server's version", async () => {
    const { link, onError, room } = await opened();
    const failed = new Error('The watch failed.');

    link.failWatchingVersion(failed);

    expect(onError.mock.calls).toStrictEqual([[failed]]);
    room.leave();
  });

  it("tells of a failure to watch the server's list", async () => {
    const { link, onError, room } = await opened();
    const failed = new Error('The watch failed.');

    link.failWatchingList(failed);

    expect(onError.mock.calls).toStrictEqual([[failed]]);
    room.leave();
  });
});

describe("a present person's name", () => {
  it('is the receipt’s once the receipt arrives, though the list came first', async () => {
    const { convex, store, link } = await opened();
    const ana = named(storeOver(convex.copy, 1), 'Ana');
    link.up();
    link.lists([mine, row(ana.id)]);
    expect(store.getSnapshot().whoIsHere).toMatchObject({ here: [{ name: 'Guest' }] });

    link.saysVersion();
    await settled();

    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: ana.id, name: 'Ana', participantId: ana.id }],
    });
  });

  it('follows a rename on the receipt', async () => {
    const { store, link } = await opened();
    const ana = named(store, 'Ana');
    link.up();
    link.lists([mine, row(ana.id)]);

    store.renameParticipant(ana.id, 'Anna');

    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: ana.id, name: 'Anna', participantId: ana.id }],
    });
  });

  it('is left as it was while the phone has no connection', async () => {
    const { scheduler, store, link } = await opened();
    const ana = named(store, 'Ana');
    link.up();
    link.lists([mine, row(ana.id)]);
    link.down();
    scheduler.advance(LOST_AFTER_MS);
    const offline = store.getSnapshot().whoIsHere;

    store.renameParticipant(ana.id, 'Anna');

    expect(store.getSnapshot().whoIsHere).toBe(offline);
  });

  it("is followed no more once the room's connection is closed", async () => {
    const { store, link, room } = await opened();
    const ana = named(store, 'Ana');
    link.up();
    link.lists([mine, row(ana.id)]);
    room.disconnect();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    store.renameParticipant(ana.id, 'Anna');

    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    room.leave();
  });
});

describe('saying who the phone is', () => {
  const ana = { id: personIdFor('Ana'), name: 'Ana', colorIdx: 0 };

  it("says the phone is here as nobody yet, then as the person it's told, under the id it watches the list as", async () => {
    const { link, room } = await opened();
    await settled();
    expect(link.did).toStrictEqual(['here phone-1 null']);
    expect(link.listedAs()).toStrictEqual(['phone-1']);

    room.provider.setIdentity(ana);
    await settled();
    expect(link.did).toStrictEqual(['here phone-1 null', `here phone-1 ${ana.id}`]);

    room.provider.setIdentity(null);
    await settled();
    expect(link.did).toStrictEqual([
      'here phone-1 null',
      `here phone-1 ${ana.id}`,
      'here phone-1 null',
    ]);
    room.leave();
  });

  it('says who the phone is on a connection opened after the last one closed, under a new id', async () => {
    const { convex, room } = await opened();
    room.provider.setIdentity(ana);
    await settled();

    room.disconnect();
    room.reconnect();
    await settled();

    expect(convex.connection(2).did).toStrictEqual([`here phone-2 ${ana.id}`]);
    expect(convex.connection(2).listedAs()).toStrictEqual(['phone-2']);
    room.leave();
  });

  it('remembers who the phone is when told while the connection is closed', async () => {
    const { convex, room } = await opened();
    room.disconnect();
    await settled();
    const said = [...convex.connection(1).did];

    room.provider.setIdentity(ana);
    await settled();
    expect(convex.connection(1).did).toStrictEqual(said);

    room.reconnect();
    await settled();
    expect(convex.connection(2).did).toStrictEqual([`here phone-2 ${ana.id}`]);
    room.leave();
  });

  it("follows the phone's page, such as taking the phone off the list as the page closes", async () => {
    const { link, page, room } = await opened();
    await settled();

    page.send('pagehide');
    await settled();

    expect(link.did).toStrictEqual(['here phone-1 null', 'leave phone-1']);
    room.leave();
  });
});

describe('waiting for the server to have every edit', () => {
  it('waits for the server to first answer, then says so', async () => {
    const { link, room } = await opened();
    const done = vi.fn();

    room.whenIdle(done);
    await settled();
    expect(done).not.toHaveBeenCalled();

    link.saysVersion();
    await settled();
    expect(done).toHaveBeenCalledOnce();
    room.leave();
  });

  it('says so at once when the server has every edit', async () => {
    const { link, store, convex, room } = await opened();
    link.saysVersion();
    named(store, 'Bea');
    await settled();
    expect(storeOver(convex.copy).getSnapshot().participants).toMatchObject([{ name: 'Bea' }]);
    const done = vi.fn();

    room.whenIdle(done);

    expect(done).toHaveBeenCalledOnce();
    room.leave();
  });

  it('waits while an edit is on its way to the server, and says so once, when the server has it', async () => {
    const { link, store, convex, room } = await opened();
    link.saysVersion();
    await settled();
    const release = convex.hold();
    named(store, 'Bea');
    const done = vi.fn();

    room.whenIdle(done);
    await settled();
    expect(done).not.toHaveBeenCalled();

    release();
    await settled();
    expect(storeOver(convex.copy).getSnapshot().participants).toMatchObject([{ name: 'Bea' }]);
    expect(done).toHaveBeenCalledOnce();

    named(store, 'Carlo');
    await settled();
    expect(done).toHaveBeenCalledOnce();
    room.leave();
  });

  it('stops waiting when told to', async () => {
    const { link, store, convex, room } = await opened();
    link.saysVersion();
    await settled();
    const release = convex.hold();
    named(store, 'Bea');
    const done = vi.fn();

    room.whenIdle(done)();
    release();
    await settled();

    expect(done).not.toHaveBeenCalled();
    room.leave();
  });

  it('says so at once while the connection is closed, though the server lacks an edit', async () => {
    const { link, store, convex, room } = await opened();
    link.saysVersion();
    await settled();
    room.disconnect();
    named(store, 'Bea');
    const done = vi.fn();

    room.whenIdle(done);

    expect(done).toHaveBeenCalledOnce();
    expect(storeOver(convex.copy).getSnapshot().participants).toStrictEqual([]);
    room.leave();
  });
});

describe("closing the room's connection, and opening it again", () => {
  it('closes the connection, takes the phone off the list, and keeps the document', async () => {
    const { link, room } = await opened();
    await settled();

    room.disconnect();
    await settled();

    expect(link.did).toContain('leave phone-1');
    expect(link.did.filter((each) => each === 'close')).toStrictEqual(['close']);
    expect(room.provider.doc.isDestroyed).toBe(false);
    room.leave();
  });

  it('follows nothing more of a connection it closed: not the server, the page, nor the clock', async () => {
    const { convex, link, store, scheduler, page, room } = await opened();
    link.up();
    link.lists([mine]);
    link.saysVersion();
    await settled();

    room.disconnect();
    await settled();
    expect(link.watching()).toBe(0);
    expect(page.listening()).toBe(0);
    expect(scheduler.pending()).toBe(0);

    // An edit made with the connection closed stays on the phone.
    named(store, 'Bea');
    await settled();
    expect(link.takes()).toBe(0);
    expect(storeOver(convex.copy).getSnapshot().participants).toStrictEqual([]);
    room.leave();
  });

  it('stops keeping the phone on the list before it closes the connection, so by then it follows the page no more', async () => {
    const { convex, page, deps } = setup();
    /** How many of the page's events the room followed each time it closed a connection. */
    const followed: number[] = [];
    const room = await openRoom(roomId, roomConfig, {
      ...deps,
      connect: (id) => {
        const link = convex.connect(id);
        return {
          ...link,
          close: async () => {
            followed.push(page.listening());
            return link.close();
          },
        };
      },
    });
    expect(page.listening()).toBeGreaterThan(0);

    room.disconnect();

    expect(followed).toStrictEqual([0]);
    room.leave();
  });

  it('closes a connection only once, however often it is told to', async () => {
    const { link, room } = await opened();

    room.disconnect();
    room.disconnect();
    await settled();

    expect(link.did.filter((each) => each === 'close')).toStrictEqual(['close']);
    room.leave();
  });

  it('tells of a connection that fails to close', async () => {
    const { link, onError, room } = await opened();
    const failed = new Error('The connection would not close.');
    link.failClosing(failed);

    room.disconnect();
    await settled();

    expect(onError.mock.calls).toStrictEqual([[failed]]);
    room.leave();
  });

  it('opens a new connection with the same document, and sends what was edited while it was closed', async () => {
    const { convex, link, store, room } = await opened();
    link.saysVersion();
    await settled();
    const { doc } = room.provider;
    room.disconnect();
    named(store, 'Bea');

    room.reconnect();
    convex.connection(2).saysVersion();
    await settled();

    expect(convex.connect.mock.calls).toStrictEqual([[roomId], [roomId]]);
    expect(room.provider.doc).toBe(doc);
    expect(storeOver(convex.copy).getSnapshot().participants).toMatchObject([{ name: 'Bea' }]);
    room.leave();
  });

  it('brings what the room gained while the connection was closed into the same document', async () => {
    const { convex, link, store, room } = await opened();
    link.saysVersion();
    await settled();
    room.disconnect();
    named(storeOver(convex.copy, 1), 'Carlo');

    room.reconnect();
    convex.connection(2).saysVersion();
    await settled();

    expect(store.getSnapshot().participants).toMatchObject([{ name: 'Carlo' }]);
    room.leave();
  });

  it('opens no second connection while one is open', async () => {
    const { convex, room } = await opened();

    room.reconnect();

    expect(convex.connect).toHaveBeenCalledOnce();
    room.leave();
  });

  it('no longer says who is here once its connection is closed, however long it stays so', async () => {
    const { scheduler, link, store, room } = await opened();
    const bea = named(store, 'Bea');
    link.up();
    link.lists([mine, row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toMatchObject({ status: 'online' });

    room.disconnect();
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    scheduler.advance(100_000);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    // Opened again with no network, it's offline once the wait for a connection is up.
    room.reconnect();
    scheduler.advance(LOST_AFTER_MS - 1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });
    scheduler.advance(1);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'offline', wereHere: [] });
    room.leave();
  });

  it('shows who is here over the new connection once it is up and lists the phone under its new id', async () => {
    const { convex, link, store, room } = await opened();
    const bea = named(store, 'Bea');
    link.up();
    link.lists([mine]);
    room.disconnect();
    room.reconnect();
    const next = convex.connection(2);

    // The old connection says nothing more to the room, which no longer knows who's here.
    link.lists([mine, row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({ status: 'opening' });

    next.up();
    next.lists([{ ...mine, phone: 'phone-2' }, row(bea.id)]);
    expect(store.getSnapshot().whoIsHere).toStrictEqual({
      status: 'online',
      here: [{ id: bea.id, name: 'Bea', participantId: bea.id }],
    });
    room.leave();
  });
});

describe('leaving the room for good', () => {
  it('closes the connection, takes the phone off the list, and destroys the document', async () => {
    const { link, scheduler, page, room } = await opened();
    await settled();

    room.leave();
    await settled();

    expect(link.did).toStrictEqual(['here phone-1 null', 'close', 'leave phone-1']);
    expect(link.watching()).toBe(0);
    expect(page.listening()).toBe(0);
    expect(scheduler.pending()).toBe(0);
    expect(room.provider.doc.isDestroyed).toBe(true);
  });

  it('destroys the document of a room whose connection was closed already, closing nothing twice', async () => {
    const { link, room } = await opened();
    room.disconnect();

    room.leave();
    await settled();

    expect(link.did.filter((each) => each === 'close')).toStrictEqual(['close']);
    expect(room.provider.doc.isDestroyed).toBe(true);
  });
});

describe('a room kept in a cache that rests it 5 s after it is left, and drops it after 2 minutes', () => {
  /** The room, kept in a cache with the app's delays, as the room's root keeps it, and shown. */
  async function cachedRoom() {
    // Saves each edit as y-indexeddb does, until the doc is destroyed, which closes the database
    // and clears nothing.
    const saved: Uint8Array[] = [];
    indexedDb((doc) => {
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Yjs gives each update as a mutable Uint8Array.
      function save(update: Uint8Array) {
        saved.push(update);
      }
      doc.on('update', save);
      doc.on('destroy', () => doc.off('update', save));
      return persistence();
    });
    const { convex, scheduler, open } = setup();
    const rooms = createRetainedCache(
      {
        load: async (_roomId: RoomId) => {
          const room = await open();
          return {
            value: room.provider,
            whenIdle: room.whenIdle,
            rest: room.disconnect,
            wake: room.reconnect,
            dispose: room.leave,
          };
        },
        scheduler,
      },
      { restAfterMs: 5000, evictAfterMs: 120_000 },
    );
    const shown = rooms.retain(roomId);
    const provider = await shown.value;
    const link = convex.connection();
    link.up();
    link.saysVersion();
    await settled();
    /** How many times the room closed a connection. */
    function closes() {
      return link.did.filter((each) => each === 'close').length;
    }
    return { convex, link, saved, scheduler, shown, provider, rooms, closes };
  }

  it('closes its connection 5 s after an online phone leaves it', async () => {
    const { scheduler, shown, provider, closes } = await cachedRoom();

    shown.release();
    scheduler.advance(4999);
    expect(closes()).toBe(0);
    scheduler.advance(1);

    expect(closes()).toBe(1);
    expect(provider.doc.isDestroyed).toBe(false);
    provider.doc.destroy();
  });

  it('stays connected while an edit waits to reach the server, and closes its connection 5 s after it does', async () => {
    const { convex, scheduler, shown, provider, closes } = await cachedRoom();
    const release = convex.hold();
    named(provider.store, 'Bea');
    await settled();

    shown.release();
    scheduler.advance(60_000);
    await settled();
    expect(closes()).toBe(0);

    release();
    await settled();
    scheduler.advance(4999);
    expect(closes()).toBe(0);
    scheduler.advance(1);
    expect(closes()).toBe(1);
    expect(storeOver(convex.copy).getSnapshot().participants).toMatchObject([{ name: 'Bea' }]);
    expect(provider.doc.isDestroyed).toBe(false);

    scheduler.advance(120_000 - 65_000);
    expect(provider.doc.isDestroyed).toBe(true);
  });

  it('opens a connection again when the room is shown again after it rested', async () => {
    const { convex, scheduler, shown, rooms, provider, closes } = await cachedRoom();
    shown.release();
    scheduler.advance(5000);
    expect(closes()).toBe(1);

    const again = rooms.retain(roomId);

    expect(await again.value).toBe(provider);
    expect(convex.connect).toHaveBeenCalledTimes(2);
    provider.doc.destroy();
  });

  it('leaves a room whose edit never reaches the server 2 minutes after it is left, with the edit still saved on the phone', async () => {
    const { convex, saved, scheduler, shown, provider, closes } = await cachedRoom();
    convex.hold();
    provider.store.setMeta('cashTipEur', amountSchema(defaultCurrencyCode).decode(4));
    await settled();

    shown.release();
    scheduler.advance(120_000 - 1);
    expect(closes()).toBe(0);
    expect(provider.doc.isDestroyed).toBe(false);
    scheduler.advance(1);

    expect(closes()).toBe(1);
    expect(provider.doc.isDestroyed).toBe(true);
    const reopened = new Y.Doc();
    for (const update of saved) Y.applyUpdate(reopened, update);
    expect(new ReceiptStore(reopened, idsInTurn()).getSnapshot().cashTipEur).toStrictEqual({
      kind: 'valid',
      value: 4,
    });
  });
});

describe('room names derived from the room id', () => {
  // This name holds each room's local data, so it must never change.
  it.each([
    [
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
      'splitsmart-p2p-urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
    ],
    [
      'urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001',
      'splitsmart-p2p-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001',
    ],
  ])('keeps the IndexedDB name for %s', (id, database) => {
    expect(indexedDbName(roomIdSchema.parse(id))).toBe(database);
  });
});

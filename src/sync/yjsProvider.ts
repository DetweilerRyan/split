import { ConvexError } from 'convex/values';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

import { type ParticipantId, type Person, parseParticipantId } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import { BROWSER_HAS_TOO_MANY_PHONES, ROOM_IS_FULL } from '@/domain/room/roomList';
import { type Scheduler, timerDelay } from '@/utils/scheduler';

import type { ConvexRoom, Here } from './convexRoomServer';
import type { PhonePage } from './phoneSignals';
import { type NewIds, ReceiptStore } from './receiptStore';
import { joinRoomPresence } from './roomPresence';
import { LOST_AFTER_MS, type RoomSignal, nextWhoIsHere } from './whoIsHere';
import { isEmptyDoc, syncRoomDoc } from './yjsRoomSync';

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
 * Each open is its own, so each must be left once.
 */
export type OpenRoom = {
  readonly provider: RoomProvider;
  /**
   * Calls `done` once the server has every edit this phone made to the room's document, or at once
   * while the room's connection is closed. It calls it at most once. Returns a function that stops
   * waiting.
   */
  readonly whenIdle: (done: () => void) => () => void;
  /**
   * Closes the room's connection, so the other phones stop seeing this one, and keeps its
   * document, so `reconnect` picks up where it left off.
   */
  readonly disconnect: () => void;
  /** Opens the room's connection again after `disconnect`. */
  readonly reconnect: () => void;
  /**
   * Leaves the room for good: it closes the connection and destroys the document, which closes
   * its IndexedDB persistence.
   */
  readonly leave: () => void;
};

/** The values the composition root sets for opening a room. */
export type OpenRoomConfig = {
  /** How long restoring the room from IndexedDB may take before opening the room fails. */
  readonly restoreWithinMs: number;
};

/** What a room's provider reaches outside itself for. The composition root passes the real ones. */
export type OpenRoomDeps = {
  /** Times restoring the room from IndexedDB, and each wait of the connection's. */
  readonly scheduler: Scheduler;
  /** Opens a connection to the server's copy of a room, such as with `connectToConvex`. */
  readonly connect: (roomId: RoomId) => ConvexRoom;
  /** What the phone says about itself, which the composition root passes its `window` for. */
  readonly page: PhonePage;
  /** Makes the id this open of the room is listed under, of at most 64 characters. */
  readonly newPhoneId: () => string;
  /** Told each time the server refuses or can't be asked. The room tries again by itself. */
  readonly onError: (error: unknown) => void;
} & NewIds;

/**
 * The other people on the server's list, each once however many phones they're on: a reloaded
 * page is a new phone, and its old row may stay for a while. It leaves out this phone's own row,
 * and any phone that hasn't said who it is yet, so a newcomer stays out of presence until they've
 * joined. A person the receipt doesn't name shows as a guest.
 */
function othersOn(
  here: readonly Here[],
  store: Pick<ReceiptStore, 'getSnapshot'>,
): readonly Person[] {
  const { participants } = store.getSnapshot();
  const people = new Set(
    here.flatMap(({ mine, person }) => (mine || person === null ? [] : person)),
  );
  return [...people].map((person) => {
    const participantId = parseParticipantId(person);
    return {
      id: person,
      name: participants.find(({ id }) => id === participantId)?.name ?? 'Guest',
      ...(participantId !== null ? { participantId } : {}),
    };
  });
}

/** A wait of `ms` that calls `done` when it's up, unless stopped first. Started twice, it's one. */
function countdown(scheduler: Pick<Scheduler, 'after'>, ms: number, done: () => void) {
  let cancel: (() => void) | null = null;
  return {
    start() {
      cancel ??= scheduler.after(ms, () => {
        cancel = null;
        done();
      });
    },
    stop() {
      cancel?.();
      cancel = null;
    },
  };
}

/**
 * Keeps the store's `whoIsHere` in step with the server: its connection, and its list of the
 * phones in the room. The list counts only once it has held this phone, since until a phone first
 * says it's here, the list may hold phones that left long ago.
 */
function followWhoIsHere(
  server: Pick<ConvexRoom, 'isConnected' | 'onConnection' | 'watchHere'>,
  phone: string,
  store: Pick<ReceiptStore, 'getSnapshot' | 'setWhoIsHere' | 'subscribe'>,
  { scheduler, onError }: Pick<OpenRoomDeps, 'scheduler' | 'onError'>,
) {
  let listed: readonly Here[] = [];
  let others: readonly Person[] = [];
  let everListed = false;
  let stopped = false;
  const lost = countdown(scheduler, LOST_AFTER_MS, () => update({ kind: 'lost' }));

  function update(signal: RoomSignal) {
    // An answer to something asked before the connection closed may still come.
    if (stopped) return;
    store.setWhoIsHere(nextWhoIsHere(store.getSnapshot().whoIsHere, signal, others));
  }
  function check() {
    if (server.isConnected() && everListed) update({ kind: 'inRoom' });
  }

  if (!server.isConnected()) lost.start();
  const stopConnection = server.onConnection((connected) => {
    if (connected) {
      lost.stop();
      check();
    } else {
      update({ kind: 'disconnected' });
      lost.start();
    }
  });
  const stopList = server.watchHere(
    phone,
    (here) => {
      listed = here;
      others = othersOn(here, store);
      if (here.some(({ mine }) => mine)) everListed = true;
      check();
    },
    onError,
  );
  // A person's name is the receipt's, which may arrive after the list does, or change under it.
  const stopNames = store.subscribe(() => {
    const named = othersOn(listed, store);
    if (named.every(({ name }, index) => name === others[index]?.name)) return;
    others = named;
    check();
  });
  return {
    /** The server put the phone on no list, since the room's is full. */
    refused() {
      everListed = false;
      update({ kind: 'refused' });
    },
    /**
     * The server put the phone on no list because its browser has as many there as one may, as
     * with a ninth tab. The phone still has the room, so the list counts without it.
     */
    keptOff() {
      everListed = true;
      check();
    },
    /** The connection is closed. Whoever was here is no longer known, until the next one says. */
    stop() {
      stopped = true;
      lost.stop();
      stopConnection();
      stopList();
      stopNames();
      store.setWhoIsHere({ status: 'opening' });
    },
  };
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
 * The room's connection: its document kept in step with the server's, and this phone kept on the
 * server's list as `person`, until stopped.
 */
function connectRoom(
  roomId: RoomId,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Yjs document, which the sync writes what it fetches to.
  doc: Y.Doc,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the store, which this tells who's here and which copy the phone holds.
  store: ReceiptStore,
  person: ParticipantId | null,
  deps: OpenRoomDeps,
) {
  const { scheduler, onError } = deps;
  const server = deps.connect(roomId);
  const sync = syncRoomDoc(doc, { server, scheduler, onError });
  // Never undone: a phone that has fetched the room once holds the room, connected or not.
  const stopFetched = sync.whenFetched(() => store.setCopy('current'));
  const phone = deps.newPhoneId();
  const who = followWhoIsHere(server, phone, store, deps);
  const presence = joinRoomPresence(
    { phone, person },
    {
      server,
      page: deps.page,
      scheduler,
      onError: (error) => {
        const refusal: unknown = error instanceof ConvexError ? error.data : null;
        if (refusal === ROOM_IS_FULL) {
          who.refused();
          return;
        }
        // Only this refusal says the list is good without the phone. Any other failure may pass.
        if (refusal === BROWSER_HAS_TOO_MANY_PHONES) who.keptOff();
        onError(error);
      },
    },
  );
  return {
    whenIdle: sync.whenIdle,
    as: (next: ParticipantId | null) => presence.as(next),
    stop() {
      stopFetched();
      who.stop();
      sync.stop();
      // Before the connection closes, as roomPresence.readme.md asks.
      presence.stop();
      server.close().catch(onError);
    },
  };
}

/**
 * The room at `roomId`, restored from IndexedDB and then connected to the server `deps.connect`
 * reaches. Each call opens the room afresh, so its caller keeps one open per room, and leaves it
 * once done. A setup that fails, such as when IndexedDB can't be opened, destroys the document
 * before it rejects, so the next call starts again.
 */
export async function openRoom(
  roomId: RoomId,
  config: OpenRoomConfig,
  deps: OpenRoomDeps,
): Promise<OpenRoom> {
  // Checked before anything is opened, so a delay no timer keeps fails first.
  timerDelay(config.restoreWithinMs);
  const doc = new Y.Doc();
  try {
    await restoreInTime(roomId, doc, config.restoreWithinMs, deps.scheduler);
  } catch (error) {
    doc.destroy();
    throw error;
  }

  const store = new ReceiptStore(doc, deps);
  // `saved` when IndexedDB restored a copy this phone kept, until the server has answered.
  store.setCopy(isEmptyDoc(doc) ? 'none' : 'saved');
  let person: ParticipantId | null = null;
  let connection: ReturnType<typeof connectRoom> | null;
  try {
    connection = connectRoom(roomId, doc, store, person, deps);
  } catch (error) {
    doc.destroy();
    throw error;
  }
  function disconnect() {
    connection?.stop();
    connection = null;
  }

  return {
    provider: {
      doc,
      store,
      setIdentity: (identity) => {
        person = identity?.id ?? null;
        connection?.as(person);
      },
    },
    // A room with no connection sends nothing more until it has one, so it has nothing left to do.
    whenIdle: (done) => {
      if (connection !== null) return connection.whenIdle(done);
      done();
      return () => undefined;
    },
    disconnect,
    reconnect: () => {
      if (connection !== null) return;
      connection = connectRoom(roomId, doc, store, person, deps);
    },
    leave: () => {
      disconnect();
      doc.destroy();
    },
  };
}

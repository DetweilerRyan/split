import * as Y from 'yjs';

import type { ParticipantId } from '@/domain/receipt/participantId';
import { type Scheduler, timerDelay } from '@/utils/scheduler';

import { type NewIds, ReceiptStore } from './receiptStore';
import { type RoomDocServer, type RoomDocSync, syncRoomDoc } from './roomDocSync';
import { type Reach, othersOnline, sameWhoIsHere, whoIsHereWith } from './roomReach';

// A room open on this phone: its document, restored from the phone and kept in step with the
// server, and the store the screens read. It knows nothing of what the server is: the room's
// composition root binds `SyncedRoomDeps` to the data service's client.

/** Whether this phone reaches the room's server, as its client and the browser say. */
export type ServerLink = {
  /** Whether it reaches the server now, and whether it ever has. */
  readonly state: () => Pick<Reach, 'connected' | 'everConnected'>;
  /** Calls `listener` each time `state` may have changed. Returns a function that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
};

export type SyncedRoomConfig = {
  /** How long the phone may be out of reach of the server before the room counts as offline. */
  readonly offlineAfterMs: number;
  /**
   * How long a push that failed waits before it goes again, in milliseconds, in turn: the first
   * after one failure, the second after the next, and so on, since a push was last taken.
   */
  readonly retryAfterMs: readonly number[];
  /** The wait in milliseconds after every failure past those, however many there are. */
  readonly thenEveryMs: number;
};

export type SyncedRoomDeps = {
  /** Restores the room's document from the copy this phone keeps. Rejects if it can't. */
  readonly restore: (doc: Y.Doc) => Promise<void>;
  /** The server's copy of this room's document. */
  readonly server: RoomDocServer;
  readonly link: ServerLink;
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** Reports a push the server refused, such as one that takes the room past its size limit. */
  readonly onRefused: (reason: unknown) => void;
  /** Reports a push that failed, which the room sends again after a wait. */
  readonly onFailed: (error: unknown) => void;
} & NewIds;

/** What the room's screens, and what tells it who's here, reach of an open room. */
export type SyncedRoomProvider = {
  readonly doc: Y.Doc;
  readonly store: ReceiptStore;
  /** Says which ids the server lists as online in this room, this phone's own among them. */
  readonly setOnline: (ids: readonly string[]) => void;
  /** Says who this phone's person is on the receipt, or null while they haven't joined. */
  readonly setYou: (you: ParticipantId | null) => void;
};

/** An open room, and how to pause its sync, resume it, or close it for good. */
export type SyncedRoom = {
  readonly provider: SyncedRoomProvider;
  /**
   * Calls `done` once the server has every edit this phone made, at once if it has, and at most
   * once. Returns a function that stops waiting.
   */
  readonly whenIdle: (done: () => void) => () => void;
  /** Stops syncing, and keeps the document, so `reconnect` picks up where it left off. */
  readonly disconnect: () => void;
  readonly reconnect: () => void;
  /** Closes the room for good: its sync, its document, and with it the IndexedDB persistence. */
  readonly leave: () => void;
};

/**
 * Calls `done` once `sync` has sent the server every edit, at once if it has, or if the room isn't
 * syncing, and at most once. Returns a function that stops waiting.
 */
function whenSynced(sync: RoomDocSync | null, done: () => void): () => void {
  if (sync === null || sync.idle()) {
    done();
    return () => {};
  }
  const stop = sync.onChange(() => {
    if (!sync.idle()) return;
    stop();
    done();
  });
  return stop;
}

/**
 * A room restored with `deps.restore` and then synced with `deps.server`. A restore that fails
 * rejects, and leaves nothing open.
 */
export async function openSyncedRoom(
  config: SyncedRoomConfig,
  deps: SyncedRoomDeps,
): Promise<SyncedRoom> {
  const { offlineAfterMs, retryAfterMs, thenEveryMs } = config;
  // Checked before anything opens, so a delay no timer keeps fails first. The sync checks its own
  // waits too, but it starts only once the saved copy is restored.
  for (const delay of [offlineAfterMs, ...retryAfterMs, thenEveryMs]) timerDelay(delay);
  const doc = new Y.Doc();
  try {
    await deps.restore(doc);
  } catch (error) {
    doc.destroy();
    throw error;
  }
  const store = new ReceiptStore(doc, deps);
  // A document nothing was ever written to has an empty state vector, which encodes as one byte.
  store.setCopy(Y.encodeStateVector(doc).byteLength > 1 ? 'saved' : 'none');

  const here: {
    onlineIds: readonly string[];
    you: ParticipantId | null;
    /** Whether the link was up when last heard from, or null while the room isn't following it. */
    connected: boolean | null;
    lost: boolean;
    stopLostTimer: () => void;
  } = { onlineIds: [], you: null, connected: null, lost: false, stopLostTimer: () => {} };

  /** Works out who's here afresh, from the link, the server's list and the receipt's people. */
  function follow(): void {
    const reach = { ...deps.link.state(), lost: here.lost };
    const { whoIsHere, participants } = store.getSnapshot();
    const others = othersOnline(here.onlineIds, participants, here.you);
    const next = whoIsHereWith(whoIsHere, reach, others);
    // Unchanged, it says nothing, so following the store's own changes below can't loop.
    if (!sameWhoIsHere(whoIsHere, next)) store.setWhoIsHere(next);
  }

  /**
   * Counts the room as offline once the link has been down for `offlineAfterMs`. The link says it
   * may have changed far more often than it goes up or down, as on each try to reconnect, so the
   * wait starts only when it goes down, and ends only when it comes back.
   */
  function onLink(): void {
    const { connected } = deps.link.state();
    if (connected !== here.connected) {
      here.connected = connected;
      here.stopLostTimer();
      here.lost = false;
      if (!connected) {
        here.stopLostTimer = deps.scheduler.after(offlineAfterMs, () => {
          here.lost = true;
          follow();
        });
      }
    }
    follow();
  }

  const open: { sync: RoomDocSync | null; unlink: () => void } = { sync: null, unlink: () => {} };

  function connect(): void {
    if (open.sync !== null) return;
    open.sync = syncRoomDoc(
      doc,
      { retryAfterMs, thenEveryMs },
      { server: deps.server, scheduler: deps.scheduler },
      {
        serverDoc: () => store.setCopy('current'),
        refused: deps.onRefused,
        failed: deps.onFailed,
      },
    );
    open.unlink = deps.link.subscribe(onLink);
    onLink();
  }

  function disconnect(): void {
    open.sync?.stop();
    open.sync = null;
    open.unlink();
    here.stopLostTimer();
    here.connected = null;
    // Who was online when the room rested may have left by the time it wakes.
    here.onlineIds = [];
  }

  // The receipt's people can change who's shown as here: a rename, or someone removed.
  store.subscribe(follow);

  connect();

  return {
    provider: {
      doc,
      store,
      setOnline(ids) {
        here.onlineIds = ids;
        follow();
      },
      setYou(you) {
        if (you === here.you) return;
        here.you = you;
        follow();
      },
    },
    whenIdle: (done) => whenSynced(open.sync, done),
    disconnect,
    reconnect: connect,
    leave() {
      disconnect();
      doc.destroy();
    },
  };
}

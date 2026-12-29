import * as Y from 'yjs';

// Keeps a phone's copy of a room's Yjs document in step with the server's: it takes each document
// the server sends, and sends the server what it lacks of this phone's edits. It knows nothing of
// what the server is: the room's composition root binds it to the data service's client.
//
// It sends a phone's whole difference from the server each time, so it relies on that difference
// being complete. A saved copy that lost an edit other edits build on never is, and the server
// refuses every push from it.

/** The server's copy of one room's document, as this phone reaches it. */
export type RoomDocServer = {
  /**
   * Calls `onDoc` with the room's whole document, as one Yjs update, now and after each change, or
   * with null for a room nothing was written to. Returns a function that stops it.
   */
  readonly watch: (onDoc: (doc: ArrayBuffer | null) => void) => () => void;
  /**
   * Sends an update for the server to merge. Whoever implements this keeps it while the phone is
   * offline and sends it once it's back, so this settles only when the server has answered.
   */
  readonly push: (update: Readonly<Uint8Array>) => Promise<unknown>;
};

/** A phone's sync of one room's document with the server. */
export type RoomDocSync = {
  /** Whether the server has every edit this phone made. */
  readonly idle: () => boolean;
  /** Calls `listener` each time `idle` may have changed. Returns a function that stops it. */
  readonly onChange: (listener: () => void) => () => void;
  /** Stops watching and sending, for good. Edits not yet sent stay on the phone. */
  readonly stop: () => void;
};

/**
 * Applies the server's document to `doc`, marked as `origin`'s, and gives what the server holds
 * as a Yjs state vector: an empty document's for a room nothing was written to.
 */
function taken(doc: Y.Doc, bytes: ArrayBuffer | null, origin: symbol): Uint8Array {
  if (bytes === null) return Y.encodeStateVector(new Y.Doc());
  const update = new Uint8Array(bytes);
  Y.applyUpdate(doc, update, origin);
  return Y.encodeStateVectorFromUpdate(update);
}

/** Where a phone's sync stands, as the checks below read it. */
type SyncState = {
  /** What the server holds, as a Yjs state vector, once it has answered. */
  readonly serverHas: Readonly<Uint8Array> | null;
  /**
   * Whether this phone may hold an edit that no push has carried. A document that holds anything
   * when syncing starts may: it was restored from the phone, with edits made offline, and a
   * deletion among them shows in no state vector.
   */
  readonly unsent: boolean;
  /** Whether the server refused the last push, and no edit has been made since. */
  readonly refused: boolean;
  readonly pushing: boolean;
  readonly stopped: boolean;
};

/** Whether a push may start: none is under way, and there's something to send that may be taken. */
function mayPush(state: SyncState): boolean {
  return !state.pushing && !state.stopped && !state.refused && state.unsent;
}

function isIdle(state: SyncState): boolean {
  return !state.unsent && !state.pushing;
}

/**
 * Starts syncing `doc` with `server`. It calls `on.serverDoc` each time the server's document is
 * in `doc`. A push the server refuses is reported to `on.refused`, and waits for this phone's next
 * edit to go again, with that edit: sending it again unchanged, as on each document from the
 * server, would only be refused again.
 */
export function syncRoomDoc(
  doc: Y.Doc,
  server: RoomDocServer,
  on: { readonly serverDoc: () => void; readonly refused: (error: unknown) => void },
): RoomDocSync {
  // What marks an update in `doc` as the server's, so it isn't sent back.
  const fromServer = Symbol('from the server');
  const listeners = new Set<() => void>();
  const state: { -readonly [Key in keyof SyncState]: SyncState[Key] } = {
    serverHas: null,
    // An empty document's state vector is one byte.
    unsent: Y.encodeStateVector(doc).byteLength > 1,
    refused: false,
    pushing: false,
    stopped: false,
  };

  function changed(): void {
    if (state.stopped) return;
    for (const listener of listeners) listener();
  }

  /** Sends what the server lacks, one push at a time, and again if an edit was made meanwhile. */
  async function push(): Promise<void> {
    if (state.serverHas === null || !mayPush(state)) return;
    state.pushing = true;
    state.unsent = false;
    try {
      await server.push(Y.encodeStateAsUpdate(doc, state.serverHas));
    } catch (error) {
      state.unsent = true;
      state.refused = true;
      if (!state.stopped) on.refused(error);
      return;
    } finally {
      state.pushing = false;
      changed();
    }
    await push();
  }

  function onUpdate(_update: Readonly<Uint8Array>, origin: unknown): void {
    if (origin === fromServer) return;
    state.unsent = true;
    state.refused = false;
    void push();
    changed();
  }
  doc.on('update', onUpdate);

  const unwatch = server.watch((bytes) => {
    state.serverHas = taken(doc, bytes, fromServer);
    on.serverDoc();
    void push();
  });

  return {
    idle: () => isIdle(state),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      if (state.stopped) return;
      state.stopped = true;
      doc.off('update', onUpdate);
      unwatch();
    },
  };
}
